// Plain fetch to the Gemini Interactions API. No SDK. Shapes from aistudio.google.com/docs (read 2026-12-05); `npm run check` proves them.
import { API, DIAGRAM, LIVE, VOICE } from '../../config/models.js';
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
  if ('audio' in part) return { type: 'audio', data: part.audio, mime_type: part.mime };
  return { type: 'text', text: part.text };
}

// `api` is only passed by scripts/check.js, to try a setting before telling the user which config line to change.
export function createGemini({ apiKey, fetch = globalThis.fetch, api = API }) {
  // The key must never reach a log, an error or the judge view, even if the other end echoes it back.
  const scrub = (text) => (apiKey ? String(text).replaceAll(apiKey, '[key]') : String(text));

  async function post(body, where, signal) {
    if (!apiKey) throw new BobError('no_key', 'GEMINI_API_KEY is empty in .env', where);
    let res;
    try {
      res = await fetch(api.url, {
        method: 'POST',
        headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json', ...(api.revision ? { 'Api-Revision': api.revision } : {}) },
        body: JSON.stringify(body),
        signal, // the caller's time limit (the proxy, or a script)
      });
    } catch (e) {
      throw new BobError(e.name === 'AbortError' ? 'slow' : 'network', scrub(e.message), where);
    }
    const reply = await res.json().catch(() => ({}));
    if (!res.ok) {
      const { code = '', message = '' } = reply.error ?? {};
      const detail = scrub(`HTTP ${res.status} ${code}: ${message}`);
      if (res.status === 404 || code === 'model_not_found') throw new BobError('model_rejected', `model id "${body.model}" was rejected; fix it in backend/config/models.js (${detail})`, where);
      if (res.status === 401 || res.status === 403) throw new BobError('bad_key', detail, where);
      if (res.status === 429) throw new BobError('rate_limited', detail, where);
      throw new BobError('upstream', detail, where);
    }
    if (reply.status !== 'completed') throw new BobError('upstream', scrub(`interaction status "${reply.status}"`), where);
    return reply.steps?.findLast((s) => s.type === 'model_output')?.content ?? [];
  }

  async function send({ route, model, level, system, parts, schema, search }, { signal } = {}) {
    const where = { component: route };
    const content = await post(
      {
        model,
        input: parts.map(toBlock),
        system_instruction: system,
        generation_config: { thinking_level: level },
        response_format: { type: 'text', mime_type: 'application/json', schema: stripSchema(schema, api.dropSchemaKeywords) },
        ...(search ? { tools: api.searchTools.map((type) => ({ type })) } : {}),
        store: false,
      },
      where,
      signal,
    );
    const blocks = content.filter((b) => b.type === 'text');
    if (!blocks.length) throw new BobError('upstream', 'no model output text in the reply', where);
    return {
      text: blocks.map((b) => b.text).join(''),
      citations: blocks
        .flatMap((b) => b.annotations ?? [])
        .filter((a) => a.type === 'url_citation')
        .map((a) => ({ url: a.url, title: a.title ?? '' })),
    };
  }

  // Text to speech (aistudio.google.com/docs/speech-generation): returns a ready-to-play WAV (24 kHz mono 16-bit).
  // voiceId: a designed voice (voice_...) to use instead of the prebuilt fallback.
  async function speak(text, { signal, voice = VOICE, voiceId } = {}) {
    const where = { component: 'speak' };
    const content = await post(
      {
        model: voice.ttsModel,
        input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style: voice.style }] }] }],
        response_format: { type: 'audio' },
        generation_config: { speech_config: [{ voice: voiceId || voice.voice }] },
        store: false,
      },
      where,
      signal ?? AbortSignal.timeout(20000),
    );
    const audio = content.find((b) => b.type === 'audio');
    if (!audio?.data) throw new BobError('upstream', 'no audio in the reply', where);
    return { audio: Buffer.from(audio.data, 'base64'), mime: audio.mime_type ?? 'audio/wav' };
  }

  // Image generation (aistudio.google.com/docs/image-generation): the photo as reference + a prompt → one JPEG, base64.
  async function draw({ prompt, image }, { signal, diagram = DIAGRAM } = {}) {
    const where = { component: 'diagram' };
    const content = await post(
      {
        model: diagram.model,
        input: [{ type: 'text', text: prompt }, ...(image ? [toBlock({ image })] : [])],
        response_format: { type: 'image', mime_type: 'image/jpeg', aspect_ratio: diagram.aspect_ratio, image_size: diagram.image_size },
        store: false,
      },
      where,
      signal ?? AbortSignal.timeout(diagram.ms),
    );
    const picture = content.findLast((b) => b.type === 'image');
    if (!picture?.data) throw new BobError('upstream', 'no image in the reply', where);
    return picture.data;
  }

  // Voice design (aistudio.google.com/docs/voice-design): makes a stored voice from a description, returns its voice_... id.
  async function designVoice(voice = VOICE) {
    const where = { component: 'speak' };
    if (!apiKey) throw new BobError('no_key', 'GEMINI_API_KEY is empty in .env', where);
    let res;
    try {
      res = await fetch(voice.voicesUrl, {
        method: 'POST',
        headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          store: true,
          voice: { model: voice.ttsModel, type: 'prompted', display_name: voice.design.display_name, language_code: voice.design.language_code, prompted: { input: voice.design.prompt } },
        }),
        signal: AbortSignal.timeout(30000),
      });
    } catch (e) {
      throw new BobError('network', scrub(e.message), where);
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.id) throw new BobError('upstream', scrub(`voice design: HTTP ${res.status} ${body.error?.message ?? 'no id'}`), where);
    return body.id;
  }

  // A one-use Live token with the setup locked in, so the phone can talk to Gemini Live without ever holding the key.
  async function liveToken(setup, { now = Date.now(), live = LIVE } = {}) {
    const where = { component: 'live' };
    if (!apiKey) throw new BobError('no_key', 'GEMINI_API_KEY is empty in .env', where);
    let res;
    try {
      res = await fetch(live.tokenUrl, {
        method: 'POST',
        headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uses: 1,
          expireTime: new Date(now + live.tokenMinutes * 60000).toISOString(),
          newSessionExpireTime: new Date(now + 60000).toISOString(),
          bidiGenerateContentSetup: setup,
        }),
        signal: AbortSignal.timeout(15000),
      });
    } catch (e) {
      throw new BobError('network', scrub(e.message), where);
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail = scrub(`HTTP ${res.status} ${body.error?.code ?? ''}: ${body.error?.message ?? ''}`);
      throw new BobError(res.status === 401 || res.status === 403 ? 'bad_key' : res.status === 429 ? 'rate_limited' : 'upstream', detail, where);
    }
    if (!body.name) throw new BobError('upstream', 'no token in the reply', where);
    return body.name;
  }

  return { name, send, speak, draw, designVoice, liveToken };
}
