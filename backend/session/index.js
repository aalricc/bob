// The whole BoB flow (spec §4.3): one handle(body) per tap, an in-memory session per session_id.
import { randomUUID } from 'node:crypto';
import { DIAGRAM, GUIDE_WAIT_MS, RLM } from '../config/models.js';
import { BobError } from '../contracts/errors.js';
import { bobBody, reply } from '../contracts/common.js';
import { log } from '../contracts/log.js';
import { validate } from '../contracts/validate.js';
import { checkRules, looksLikeOrders, plainText } from '../rules/index.js';
import { getGuide, listIds } from '../fetch/cache.js';
import * as fetchStage from '../fetch/index.js';
import * as spotStage from '../spot/index.js';
import * as sliceStage from '../slice/index.js';
import * as verifyStage from '../verify/index.js';
import * as rescueStage from '../rescue/index.js';
import * as diagramStage from '../diagram/index.js';

export const RESCUE_RE = /didn.?t work|not working|doesn.?t work|why|stuck|error/i;
const MAX_SESSIONS = 500; // shortcut: oldest sessions are dropped past this; use a real store if BoB runs on more than one instance

// Step 1 for an unseen device while its guide is still being searched for.
const READING = { text: '', badge: 'Reading your device', source_url: '', fallback: true, pending: true };
const wait = (ms) => new Promise((r) => setTimeout(r, ms, null).unref?.());

export function createSessions({ callModel, guidesDir, guideWaitMs = GUIDE_WAIT_MS, diagramWaitMs = DIAGRAM.waitMs, draw, speak }) {
  const sessions = new Map();
  const searching = new Map(); // device_id → the one guide search running for it, shared by every session
  const drawing = new Map(); // device_id → the one picture being drawn for it; gone once it is saved or has failed
  const drawFails = new Map(); // device_id → { tries, why }: a failed picture is tried again on the next tap, up to MAX_DRAWS
  const MAX_DRAWS = 3;

  // The face of the device a step's buttons are on: the picture for that face, with the rings on it.
  function picture(s, keys, wanted) {
    const { view, marks } = diagramStage.pictureFor(s.diagram, keys, wanted);
    return { marks, view, diagram: s.diagram ? `/api/diagram/${s.device_id}.jpg${view === 'front' ? '' : `?v=${view}`}` : '' };
  }

  // A step that needs another face of the device (the back, say): that face is drawn now if it never was, and the step's buttons
  // are picked on it. If it cannot be drawn the step stays as written, on the front picture. Changes out.step in place.
  async function withFace(s, out, ctx) {
    const step = out.step;
    const view = step.view ?? 'front';
    if (view === 'front' || !s.diagram) return out;
    try {
      if (!s.diagram.views.includes(view)) {
        if (!draw || !s.diagram.faces.includes(view)) throw new Error(`the ${view} is not a face with controls`);
        s.diagram = await diagramStage.addFace(s, view, { draw, callModel: ctx.callModel, guidesDir: ctx.guidesDir });
      }
      if (!(step.keys ?? []).some((id) => s.diagram.keys.find((k) => k.id === id)?.view === view)) step.keys = await diagramStage.pickKeys(s.diagram, view, step.instruction_text, ctx.callModel);
    } catch (e) {
      log('diagram', 5, `${s.device_id}: no picture of the ${view} for this step (${e.code ?? e.message}); showing the front`);
      step.view = 'front';
      step.keys = [];
    }
    return out;
  }

  // The audio for a line is made in the background too, so it is ready when the phone asks for it.
  const warm = (text) => text && speak?.(text).catch(() => {});

  // The next steps are written (RLM.ahead of them, so "I'm done" is a lookup) as if the person does each step as told. The chain is for the step on screen: any other
  // route (a new goal, help, the person going back) throws it away and starts again from the new step.
  function aheadFrom(s, restart) {
    if (restart) {
      s.ahead = [];
      s.aheadEnd = Promise.resolve({ history: s.history, cur: s.step });
    }
    const bg = { callModel, guidesDir }; // no per-tap trace: the tap that started this has long gone
    const chain = s.ahead;
    while (chain.length < RLM.ahead) {
      const next = s.aheadEnd.then(async ({ history, cur }) => {
        if (cur.finished) throw new Error('already finished');
        if (s.ahead !== chain) throw new Error('replaced');
        const session = { ...s, history: [...history, cur] };
        const out = await withFace(s, await sliceStage.run({ session, image: s.image, screen_state: 'unknown: the photo was taken before the steps already done; assume they were done as told' }, bg), bg);
        warm(out.step.instruction_text);
        const { step_number: number, instruction_text, target_box, arrow_direction, expected_result, source_badge, keys = [], view = 'front', finished } = out.step;
        return { out, history: session.history, cur: { number, instruction_text, target_box, arrow_direction, expected_result, source_badge, keys, view, finished } };
      });
      next.catch(() => {}); // nobody may be waiting; a failure only means the tap writes the step itself
      s.aheadEnd = next;
      chain.push(next);
    }
  }

  async function handle(body) {
    const problems = validate(bobBody, body ?? {});
    if (problems.length) throw new BobError('bad_request', problems.join('; '), { component: 'session', stage: 1 });

    const id = body.session_id && sessions.has(body.session_id) ? body.session_id : randomUUID();
    if (!sessions.has(id)) {
      sessions.set(id, { device_id: '', make: '', model: '', screen_state: '', look: '', image: '', guide: null, diagram: null, goal: '', step: null, history: [], fails: 0, done: false, ahead: [], aheadEnd: null });
      if (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
    }
    const s = sessions.get(id);
    const trace = [];
    const ctx = {
      guidesDir,
      trace,
      callModel: (request, meta = {}) =>
        callModel(request, { ...meta, onTrace: (row) => row.status !== 'running' && trace.push({ stage: row.stage, route: row.route, model: row.model, level: row.level, status: row.status, ms: row.ms, note: row.note }) }),
    };
    const send = (status, fields) => reply(id, status, { diagram: s.diagram ? `/api/diagram/${s.device_id}.jpg` : '', ...fields }, trace);

    try {
      return await flow(s, body, ctx, send);
    } catch (e) {
      if (!(e instanceof BobError) || e.code === 'bad_request') throw e;
      // A failed model call keeps the session as it was, so the same tap can simply be tried again.
      return send('need_photo', { message: e.userMessage });
    }
  }

  async function flow(s, body, ctx, send) {
    const { action } = body;
    if (body.image) s.image = body.image;
    const image = s.image; // "I'm done" sends no photo: the last one is reused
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
      // What the model read off the photo is untrusted text: a sticker can say anything. Cleaned before it is reused.
      const [make, model] = [plainText(spot.make, 80), plainText(spot.model, 80)];
      if (!spot.identified || !model) return send('need_photo', { message: 'Show me the label with the model name.' });
      Object.assign(s, { device_id: spot.device_id, make, model, screen_state: plainText(spot.screen_state, 300), look: plainText(spot.look, 240) });
    }
    // BoB's picture of the device: drawn in the background the first time, then read from the cache on every tap.
    s.diagram ??= await diagramStage.getDiagram(ctx.guidesDir, s.device_id);
    if (!s.diagram) startDrawing(s, ctx);

    // An Ask with no words: name the device and ask what they need. The guide search starts now, so it is often
    // ready by the time they answer.
    if (!user_text && (action === 'ask' || !s.step)) {
      if (!s.guide || s.guide.pending) s.guide = (await getGuide(ctx.guidesDir, s.device_id)) ?? (startSearch(s, ctx), READING);
      Object.assign(s, { step: null, history: [], fails: 0, done: false });
      const name = s.model.toLowerCase().startsWith(s.make.toLowerCase()) ? s.model : `${s.make} ${s.model}`.trim();
      const message = `This is ${name || 'your device'}. What do you need help with?`;
      warm(message); // spoken while the picture finishes
      await awaitPicture(s, ctx); // "This is X" comes with BoB's picture of it
      return send('ready', { message });
    }

    // Gateway: model known? Hot path loads the cached guide with no model call.
    if (!s.guide || s.guide.pending) s.guide = (await getGuide(ctx.guidesDir, s.device_id)) ?? (await searchGuide(s, ctx));
    await awaitPicture(s, ctx);

    const showStep = (out, extra = '', fromAhead = false) => {
      const step = out.step;
      if (step.finished && s.history.length) {
        s.step = null;
        s.done = true;
        s.ahead = [];
        return send('done', { message: step.instruction_text || 'All done. Nice work!', source_badge: step.source_badge });
      }
      const ruled = checkRules(step.instruction_text);
      if (ruled.blocked) {
        log('rules', 5, `blocked a step (${ruled.rule}) before it was shown`);
        s.step = null;
        return send('stopped', { message: ruled.message });
      }
      const keys = step.keys ?? [];
      const view = step.view ?? 'front';
      s.step = { number: step.step_number, instruction_text: step.instruction_text, target_box: step.target_box, arrow_direction: step.arrow_direction, expected_result: step.expected_result, source_badge: step.source_badge, keys, view };
      aheadFrom(s, !fromAhead);
      return send('step', { ...step, message: extra, ...picture(s, keys, view) });
    };
    const rescue = async (sees) => {
      const out = await withFace(s, await rescueStage.run({ session: s, image, sees, user_text }, ctx), ctx);
      s.fails = 0;
      return showStep(out);
    };

    // "I'm stuck": stage 7 with what the person says is wrong. On an earlier step (they went back), that step is the one
    // fixed, and the steps after it are dropped: new ones follow the fix.
    if (action === 'help' && s.step) {
      const at = body.at_step;
      if (at && at <= s.history.length) Object.assign(s, { step: s.history[at - 1], history: s.history.slice(0, at - 1) });
      return rescue('');
    }

    // Rescue trigger: an active step, and two fails or "that didn't work".
    if (s.step && (s.fails >= 2 || RESCUE_RE.test(user_text))) return rescue('');

    // "Done, next step": trust the person, skip the photo check, and slice the next step on the fresh photo.
    if (action === 'done' && s.step) {
      // The next step has usually been written already (aheadFrom): wait for it if it is still being written.
      const written = body.image ? null : await s.ahead.shift()?.catch(() => null);
      s.history.push(s.step);
      s.fails = 0;
      if (written) {
        ctx.trace.push({ stage: 4, route: 'slice', status: 'ok', ms: 0, note: 'written ahead while the last step was being done' });
        return showStep(written.out, '', true);
      }
      // No new photo came with "I'm done": the one BoB has is from before the steps already done.
      const screen_state = body.image ? '' : 'unknown: the photo was taken before the steps already done; assume they were done as told';
      return showStep(await withFace(s, await sliceStage.run({ session: s, image, screen_state }, ctx), ctx));
    }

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
        return showStep(await withFace(s, await sliceStage.run({ session: s, image, screen_state: v.sees }, ctx), ctx));
      }
      if (++s.fails >= 2) return rescue(v.sees);
      const { number: step_number, instruction_text, arrow_direction, source_badge, keys, view } = s.step;
      return send('step', { step_number, instruction_text, arrow_direction, source_badge, target_box: v.target_box, ...picture(s, keys, view), message: 'Not quite, try once more.' });
    }

    // Ask (or done / help / check-in with no step yet): start the goal over at step 1.
    Object.assign(s, { goal: user_text, history: [], fails: 0, done: false, step: null });
    return showStep(await withFace(s, await sliceStage.run({ session: s, image, screen_state: s.screen_state }, ctx), ctx));
  }

  // Stage 3 for an unseen device. The search keeps going after this reply if it is slow, and saves the guide for the next
  // tap; until then the step comes from the photo. A failed search is dropped, so the next tap starts a fresh one.
  function startSearch(s, ctx) {
    let search = searching.get(s.device_id);
    if (!search) {
      search = fetchStage.run({ device_id: s.device_id, make: s.make, model: s.model }, ctx).finally(() => searching.delete(s.device_id));
      search.catch((e) => log('fetch', 3, `${s.device_id}: guide search failed (${e.code ?? e.message}); the next tap tries again`));
      searching.set(s.device_id, search);
    }
    return search;
  }

  // Runs with the plain callModel (no per-tap trace): the reply that started it has long gone by the time it finishes.
  function startDrawing(s, ctx) {
    const id = s.device_id;
    if (!draw || drawing.has(id) || (drawFails.get(id)?.tries ?? 0) >= MAX_DRAWS) return;
    const job = diagramStage.make({ device_id: id, make: s.make, model: s.model, look: s.look }, { draw, callModel, guidesDir: ctx.guidesDir });
    job.then(
      () => drawFails.delete(id),
      (e) => {
        const why = `${e.code ?? 'error'}: ${String(e.detail ?? e.message).slice(0, 200)}`;
        drawFails.set(id, { tries: (drawFails.get(id)?.tries ?? 0) + 1, why });
        log('diagram', 5, `${id}: drawing failed (${why}); the next tap tries again, up to ${MAX_DRAWS} times`);
      },
    ).finally(() => drawing.delete(id));
    drawing.set(id, job);
  }

  // Steps are shown on BoB's picture, so wait for it (it has been drawing since spot), up to diagramWaitMs.
  async function awaitPicture(s, ctx) {
    if (!s.diagram && drawing.has(s.device_id)) await Promise.race([drawing.get(s.device_id).catch(() => null), wait(diagramWaitMs)]);
    s.diagram ??= await diagramStage.getDiagram(ctx.guidesDir, s.device_id);
    if (!s.diagram) ctx.trace.push({ stage: 5, route: 'diagram', model: DIAGRAM.model, status: drawing.has(s.device_id) ? 'drawing' : 'failed', note: drawFails.get(s.device_id)?.why ?? 'not drawn yet' });
  }

  async function searchGuide(s, ctx) {
    const search = startSearch(s, ctx);
    const guide = await Promise.race([search, wait(guideWaitMs)]);
    if (guide) return guide;
    log('fetch', 3, `${s.device_id}: guide not ready after ${guideWaitMs / 1000} s; answering from the photo while the search goes on`);
    return READING;
  }

  return { handle, sessions, searching, drawing };
}
