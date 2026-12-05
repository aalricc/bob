// The model gateway. Every model call in BoB goes through callModel.
import { CALL_LIMIT_MS, LIMIT_FACTOR, MODELS, ROUTE_LIMIT_MS, ROUTES } from '../config/models.js';
import { BobError } from '../contracts/errors.js';
import { log } from '../contracts/log.js';
import { clip, validate } from '../contracts/validate.js';

let nextId = 1;
const SLOW = Symbol('slow');

export function createProxy({ provider }) {
  // provider.send raced against the clock, so callModel returns on time even if a provider ignores the signal.
  async function sendWithin(limitMs, request) {
    const abort = new AbortController();
    let timer;
    const sending = provider.send(request, { signal: abort.signal });
    sending.catch(() => {}); // after a timeout nobody waits for this; a late failure must not crash the server
    try {
      return await Promise.race([sending, new Promise((_, reject) => (timer = setTimeout(reject, limitMs, SLOW)))]);
    } finally {
      clearTimeout(timer);
      abort.abort();
    }
  }

  // request: { route, system, parts: [{text}|{image}|{video}|{audio,mime}], schema, search?, retrySlow? (default true) }
  // meta: { stage, onTrace(row), note? }. Returns { data, citations }.
  async function callModel(request, meta = {}) {
    const { route } = request;
    const where = { component: String(route), stage: meta.stage };
    if (!Object.hasOwn(ROUTES, route)) throw new BobError('bad_request', `unknown route "${route}"`, where);

    const [key, level] = ROUTES[route];
    const model = MODELS[key];
    const limitMs = (ROUTE_LIMIT_MS[route] ?? CALL_LIMIT_MS[level] * (request.search ? 2 : 1)) * (LIMIT_FACTOR[provider.name] ?? 1);
    const id = nextId++;
    const started = Date.now();
    const trace = (status, note = '') => {
      const ms = Date.now() - started;
      if (status !== 'running') log(route, meta.stage, `${model}/${level} ${status} ${ms}ms${note ? ' ' + note : ''}`);
      meta.onTrace?.({ id, stage: meta.stage, route, model, level, status, ms, note });
    };

    trace('running');
    try {
      let malformed = 0;
      let slow = 0;
      for (;;) {
        let reply;
        try {
          reply = await sendWithin(limitMs, { route, model, level, system: request.system, parts: request.parts, schema: request.schema, search: Boolean(request.search) });
        } catch (e) {
          if (e !== SLOW) throw e;
          if (++slow === 2 || request.retrySlow === false) throw new BobError('slow', `no answer after ${limitMs / 1000} s, twice`, where);
          trace('retry', `slow: no answer after ${limitMs / 1000} s, trying again`);
          continue;
        }
        let value;
        let problems;
        try {
          value = clip(request.schema, JSON.parse(reply.text));
          problems = validate(request.schema, value);
        } catch (e) {
          problems = [`not JSON: ${e.message}`];
        }
        if (problems.length) {
          if (++malformed === 2) throw new BobError('bad_output', problems.slice(0, 5).join('; '), where);
          trace('retry', `retry asked: ${problems[0]}`);
          continue;
        }
        trace('ok', meta.note ?? '');
        return { data: value, citations: reply.citations ?? [] };
      }
    } catch (e) {
      const err = e instanceof BobError ? new BobError(e.code, e.detail, where) : new BobError('upstream', e.message, where);
      trace('error', `${err.code}: ${err.detail}`);
      throw err;
    }
  }

  return { callModel };
}
