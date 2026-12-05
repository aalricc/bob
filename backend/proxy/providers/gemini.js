// Plain fetch to the Gemini Interactions API. No SDK. Request shape: docs/api-notes.md.
import { API } from '../../config/models.js';
import { BobError } from '../../contracts/errors.js';

export const name = 'gemini';

// A schema without the keywords the API refuses. Property names are kept even when they look like a keyword.
export function stripSchema(schema, drop) {
  const out = {};
  for (const [key, value] of Object.entries(schema)) {
    if (drop.includes(key)) continue;
    out[key] =
      key === 'properties'
        ? Object.fromEntries(Object.entries(value).map(([k, child]) => [k, stripSchema(child, drop)]))
        : key === 'items'
          ? stripSchema(value, drop)
          : value;
  }
  return out;
}

// One BoB part → one Interactions input block.
export function toBlock(part) {
  if ('image' in part) return { type: 'image', data: part.image, mime_type: 'image/jpeg' };
  if ('video' in part) return { type: 'video', uri: part.video };
  return { type: 'text', text: part.text };
}

// `api` is only passed by scripts/check.js, to try a setting before telling the user which config line to change.
export function createGemini({ apiKey, fetch = globalThis.fetch, api = API }) {
  // The key must never reach a log, an error or the judge view, even if the other end echoes it back.
  const scrub = (text) => (apiKey ? String(text).replaceAll(apiKey, '[key]') : String(text));

  async function send({ route, model, level, system, parts, schema, search }, { signal } = {}) {
    const where = { component: route };
    if (!apiKey) throw new BobError('no_key', 'GEMINI_API_KEY is empty in .env', where);

    let res;
    try {
      res = await fetch(api.url, {
        method: 'POST',
        headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json', ...(api.revision ? { 'Api-Revision': api.revision } : {}) },
        body: JSON.stringify({
          model,
          input: parts.map(toBlock),
          system_instruction: system,
          generation_config: { thinking_level: level },
          response_format: { type: 'text', mime_type: 'application/json', schema: stripSchema(schema, api.dropSchemaKeywords) },
          ...(search ? { tools: api.searchTools.map((type) => ({ type })) } : {}),
          store: false,
        }),
        signal,
      });
    } catch (e) {
      throw new BobError(e.name === 'AbortError' ? 'slow' : 'network', scrub(e.message), where);
    }
    const body = await res.json().catch(() => ({}));

    if (!res.ok) {
      const { code = '', message = '' } = body.error ?? {};
      const detail = scrub(`HTTP ${res.status} ${code}: ${message}`);
      if (res.status === 404 || code === 'model_not_found') throw new BobError('model_rejected', `model id "${model}" was rejected; fix it in backend/config/models.js (${detail})`, where);
      if (res.status === 401 || res.status === 403) throw new BobError('bad_key', detail, where);
      if (res.status === 429) throw new BobError('rate_limited', detail, where);
      throw new BobError('upstream', detail, where);
    }
    if (body.status !== 'completed') throw new BobError('upstream', scrub(`interaction status "${body.status}"`), where);

    const blocks = (body.steps?.findLast((s) => s.type === 'model_output')?.content ?? body.outputs ?? []).filter((b) => b.type === 'text');
    if (!blocks.length) throw new BobError('upstream', 'no model output text in the reply', where);
    return {
      text: blocks.map((b) => b.text).join(''),
      citations: blocks
        .flatMap((b) => b.annotations ?? [])
        .filter((a) => a.type === 'url_citation')
        .map((a) => ({ url: a.url, title: a.title ?? '' })),
    };
  }

  return { name, send };
}
