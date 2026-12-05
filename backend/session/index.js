// The whole BoB flow (spec §4.3): one handle(body) per tap, an in-memory session per session_id.
import { randomUUID } from 'node:crypto';
import { BobError } from '../contracts/errors.js';
import { bobBody, reply } from '../contracts/common.js';
import { log } from '../contracts/log.js';
import { validate } from '../contracts/validate.js';
import { checkRules, looksLikeOrders } from '../rules/index.js';
import { getGuide, listIds } from '../fetch/cache.js';
import * as fetchStage from '../fetch/index.js';
import * as spotStage from '../spot/index.js';
import * as sliceStage from '../slice/index.js';
import * as verifyStage from '../verify/index.js';
import * as rescueStage from '../rescue/index.js';

export const RESCUE_RE = /didn.?t work|not working|doesn.?t work|why|stuck|error/i;
const DEFAULT_GOAL = 'What is this and how do I use it?';
const MAX_SESSIONS = 500; // shortcut: oldest sessions are dropped past this; use a real store if BoB runs on more than one instance

export function createSessions({ callModel, guidesDir }) {
  const sessions = new Map();

  async function handle(body) {
    const problems = validate(bobBody, body ?? {});
    if (problems.length) throw new BobError('bad_request', problems.join('; '), { component: 'session', stage: 1 });
    if (body.action === 'check_in' && !body.image) throw new BobError('bad_request', 'check_in needs an image', { component: 'session', stage: 6 });

    const id = body.session_id && sessions.has(body.session_id) ? body.session_id : randomUUID();
    if (!sessions.has(id)) {
      sessions.set(id, { device_id: '', make: '', model: '', screen_state: '', guide: null, goal: '', step: null, history: [], fails: 0, done: false });
      if (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
    }
    const s = sessions.get(id);
    const trace = [];
    const ctx = {
      guidesDir,
      callModel: (request, meta = {}) =>
        callModel(request, { ...meta, onTrace: (row) => row.status !== 'running' && trace.push({ stage: row.stage, route: row.route, model: row.model, level: row.level, status: row.status, ms: row.ms, note: row.note }) }),
    };
    const send = (status, fields) => reply(id, status, fields, trace);

    try {
      return await flow(s, body, ctx, send);
    } catch (e) {
      if (!(e instanceof BobError) || e.code === 'bad_request') throw e;
      // A failed model call keeps the session as it was, so the same tap can simply be tried again.
      return send('need_photo', { message: e.userMessage });
    }
  }

  async function flow(s, body, ctx, send) {
    const { action, image } = body;
    let user_text = (body.user_text ?? '').trim();

    // Stage 1: code guardrails, no model.
    if (looksLikeOrders(user_text)) {
      log('rules', 1, 'dropped user text that reads like orders to the model');
      user_text = '';
    }
    const asked = checkRules(user_text);
    if (asked.blocked) return send('stopped', { message: asked.message });
    if (!image) return send('need_photo', { message: 'Point the camera at the device, then ask again.' });

    // Stage 2: only until the device is known.
    if (!s.device_id) {
      const spot = await spotStage.run({ image, user_text, knownIds: await listIds(ctx.guidesDir) }, ctx);
      if (!spot.identified) return send('need_photo', { message: 'Show me the label with the model name.' });
      Object.assign(s, { device_id: spot.device_id, make: spot.make, model: spot.model, screen_state: spot.screen_state });
    }

    // Gateway: model known? Hot path loads the cached guide with no model call.
    if (!s.guide) {
      s.guide = (await getGuide(ctx.guidesDir, s.device_id)) ?? (await fetchStage.run({ device_id: s.device_id, make: s.make, model: s.model }, ctx));
    }

    const showStep = (out, extra = '') => {
      const step = out.step;
      const ruled = checkRules(step.instruction_text);
      if (ruled.blocked) {
        log('rules', 5, `blocked a step (${ruled.rule}) before it was shown`);
        s.step = null;
        return send('stopped', { message: ruled.message });
      }
      s.step = { number: step.step_number, instruction_text: step.instruction_text, target_box: step.target_box, arrow_direction: step.arrow_direction, expected_result: step.expected_result, source_badge: step.source_badge };
      return send('step', { ...step, message: extra });
    };
    const rescue = async (sees) => {
      const out = await rescueStage.run({ session: s, image, sees, user_text }, ctx);
      s.fails = 0;
      return showStep(out);
    };

    // Rescue trigger: an active step, and two fails or "that didn't work".
    if (s.step && (s.fails >= 2 || RESCUE_RE.test(user_text))) return rescue('');

    if (action === 'check_in' && s.step) {
      const v = await verifyStage.run({ image, goal: s.goal, step: s.step }, ctx);
      if (v.worked && v.all_done) {
        s.history.push(s.step);
        s.step = null;
        s.done = true;
        return send('done', { message: 'All done. Nice work!', source_badge: s.guide.badge });
      }
      if (v.worked) {
        s.history.push(s.step);
        s.fails = 0;
        return showStep(await sliceStage.run({ session: s, image, screen_state: v.sees }, ctx));
      }
      if (++s.fails >= 2) return rescue(v.sees);
      const { number: step_number, instruction_text, arrow_direction, source_badge } = s.step;
      return send('step', { step_number, instruction_text, arrow_direction, source_badge, target_box: v.target_box, message: 'Not quite, try once more.' });
    }

    // Ask (or a check-in with nothing to check): start the goal over at step 1.
    Object.assign(s, { goal: user_text || DEFAULT_GOAL, history: [], fails: 0, done: false, step: null });
    return showStep(await sliceStage.run({ session: s, image, screen_state: s.screen_state }, ctx));
  }

  return { handle, sessions };
}
