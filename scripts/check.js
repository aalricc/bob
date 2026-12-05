// npm run check: try every model, level, tool and input BoB uses against the real key.
// Prints OK, or FAILED + FIX: with the one line to change in backend/config/models.js. Ends with ALL OK, or exits 1.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { make as makeDiagram } from '../backend/diagram/index.js';
import { pathToFileURL } from 'node:url';
import { API, DIAGRAM, LIVE, MODELS, ROUTES, VOICE } from '../backend/config/models.js';
import { bool, obj, str } from '../backend/contracts/common.js';
import { createGemini } from '../backend/proxy/providers/gemini.js';
import { createProxy } from '../backend/proxy/index.js';
import { openRepl } from '../backend/rlmenv/index.js';
import { createVoice } from '../backend/voice/index.js';
import { liveSetup } from '../backend/live/index.js';
import { asText } from '../phone/live/live.js';

const OK_SCHEMA = obj({ ok: bool() });
const SAY_OK = [{ text: 'Reply with {"ok": true}.' }];
const PHOTO = new URL('../tests/live/photos/calculator.jpg', import.meta.url);
const VIDEO = 'https://www.youtube.com/watch?v=9hE5-98ZeCg'; // the example in the official video-understanding docs
const DROPPABLE = ['maxLength', 'maxItems', 'minItems', 'minimum', 'maximum', 'additionalProperties'];
const CONFIG = 'backend/config/models.js';

// Each check: run(provider) throws on failure; alts are other settings to try, and the FIX line if one works.
// Mint a Live token, open the socket, send setup, say "Say OK", and wait for audio or turnComplete.
export const tryLive = ({ wsUrl = LIVE.wsUrl, WS = globalThis.WebSocket, waitMs = 20000 } = {}) => async (p) => {
  if (typeof p.liveToken !== 'function') throw new Error('provider.liveToken is missing in backend/proxy/providers/gemini.js');
  const token = await p.liveToken(liveSetup());
  await new Promise((resolve, reject) => {
    const ws = new WS(`${wsUrl}?access_token=${encodeURIComponent(token)}`);
    const done = (err) => {
      clearTimeout(timer);
      ws.onclose = ws.onmessage = null;
      ws.close();
      err ? reject(err) : resolve();
    };
    const timer = setTimeout(() => done(new Error(`no answer within ${waitMs / 1000} s`)), waitMs);
    ws.onopen = () => ws.send(JSON.stringify({ setup: { model: `models/${LIVE.model}` } }));
    ws.onmessage = async (e) => {
      let m;
      try {
        m = JSON.parse(await asText(e.data));
      } catch {
        return;
      }
      if (m.setupComplete) ws.send(JSON.stringify({ realtimeInput: { text: 'Say OK' } }));
      if (m.serverContent?.turnComplete || m.serverContent?.modelTurn?.parts?.some((x) => x.inlineData)) done();
    };
    ws.onerror = () => {};
    ws.onclose = (e) => done(new Error(`socket closed: ${e.code} ${e.reason ?? ''}`.trim()));
  });
};

export function checks({ photo = () => readFileSync(PHOTO).toString('base64'), WS } = {}) {
  const ask = (route, extra = {}) => async (p) => {
    const [key, level] = ROUTES[route] ?? ['hydrogen', 'low'];
    const { text } = await p.send({ route, model: MODELS[key], level, system: 'Answer in JSON.', parts: SAY_OK, schema: OK_SCHEMA, search: false, ...extra });
    JSON.parse(text);
  };
  const list = [];

  for (const [key, id] of Object.entries(MODELS)) {
    list.push({
      name: `model ${id}`,
      run: (p) => p.send({ route: 'check', model: id, level: 'low', system: 'Answer in JSON.', parts: SAY_OK, schema: OK_SCHEMA }).then((r) => JSON.parse(r.text)),
      fix: `${key}: '<a model id your key can use>',   (MODELS in ${CONFIG})`,
      alts: [{ api: { revision: '' }, fix: `revision: '',   (API in ${CONFIG}: the Api-Revision header is refused)` }],
    });
  }

  const seen = new Set();
  for (const [route, [key, level]] of Object.entries(ROUTES)) {
    if (seen.has(`${key}/${level}`)) continue;
    seen.add(`${key}/${level}`);
    list.push({
      name: `level ${MODELS[key]}/${level} (route ${route})`,
      run: ask(route),
      fix: `'${route}': ['${key}', '<another level: low, medium or high>'],   (ROUTES in ${CONFIG})`,
    });
  }

  list.push({
    name: 'google_search + url_context with a JSON schema',
    run: ask('fetch', { search: true, schema: obj({ ok: bool(), title: str(200) }), parts: [{ text: 'Search the web for the TI-84 Plus CE user manual. Reply {"ok": true, "title": <its title>}.' }] }),
    fix: `searchTools: [...],   (API in ${CONFIG}: search + url_context + schema is refused for this key)`,
    alts: [
      { api: { dropSchemaKeywords: DROPPABLE }, fix: `dropSchemaKeywords: ${JSON.stringify(DROPPABLE)},   (API in ${CONFIG})` },
      { api: { searchTools: ['google_search'] }, fix: `searchTools: ['google_search'],   (API in ${CONFIG}: url_context is refused)` },
    ],
  });

  list.push({
    name: 'image input (base64 JPEG)',
    run: async (p) => ask('spot', { parts: [{ image: photo() }, SAY_OK[0]] })(p),
    fix: `the image block in toBlock() (backend/proxy/providers/gemini.js) does not match the API's image block (aistudio.google.com/docs/image-understanding)`,
  });

  list.push({
    name: 'YouTube video input (optional: guide tier 2)',
    optional: true,
    run: ask('fetch.video', { parts: [{ video: VIDEO }, SAY_OK[0]] }),
    fix: `video: false,   (API in ${CONFIG}: turns off the YouTube tier)`,
  });

  let spoken = null;
  const voiceOf = (p) => createVoice({ provider: p, callModel: createProxy({ provider: p }).callModel });
  list.push({
    name: 'voice: speak (TTS)',
    run: async (p) => {
      const voice = voiceOf(p);
      if (!voice) throw new Error('the provider has no speak()');
      spoken = await voice.speak('Press the blue second button.');
      if (!spoken?.audio?.length) throw new Error('no audio came back');
    },
    fix: `ttsModel: '${VOICE.ttsModel}', voice: '${VOICE.voice}'   (VOICE in ${CONFIG}: use a TTS model and voice your key can use)`,
  });
  list.push({
    name: 'voice: Singapore accent (voice design, optional: BoB falls back to the prebuilt voice)',
    optional: true,
    run: async (p) => {
      if (!VOICE.design) return;
      const id = await p.designVoice(VOICE);
      if (!/^voice_/.test(id)) throw new Error(`unexpected voice id ${id}`);
      await p.speak('Press the blue second button, top left.', { voiceId: id });
    },
    fix: `design: { language_code: 'en' ... }   (VOICE.design in ${CONFIG}: try language_code 'en', or set design: null to keep ${VOICE.voice})`,
  });
  list.push({
    name: 'voice: listen (audio in → text)',
    run: async (p) => {
      if (!spoken) throw new Error('needs the speak check to pass first (its audio is the test clip)');
      const text = await voiceOf(p).listen(spoken.audio, spoken.mime);
      if (!String(text).trim()) throw new Error('empty transcript');
    },
    fix: `listen: ${JSON.stringify(ROUTES.listen)},   (ROUTES in ${CONFIG})`,
  });

  list.push({
    name: `diagram: ${DIAGRAM.model} draws the device (optional: without it steps keep the arrow on the photo)`,
    optional: true,
    run: async (p) => {
      // Draw, then find the buttons on the drawing: the same two calls BoB makes, written to a throwaway folder.
      const guidesDir = mkdtempSync(join(tmpdir(), 'bob-check-'));
      const { keys } = await makeDiagram({ device_id: 'check_device', make: '', model: 'device in the photo', image: photo() }, { draw: p.draw, callModel: createProxy({ provider: p }).callModel, guidesDir });
      if (!keys.length) throw new Error('a picture came back, but no buttons were found on it');
    },
    fix: `model: '<an image model your key can use>'   (DIAGRAM in ${CONFIG})`,
  });

  const plainWs = LIVE.wsUrl.replace(/Constrained$/, '');
  list.push({
    name: `live: ${LIVE.model} token + socket + "Say OK"`,
    run: tryLive({ WS }),
    fix: `model: '${LIVE.model}', / voice: '${LIVE.voice}', / wsUrl   (LIVE in ${CONFIG})`,
    alts: plainWs !== LIVE.wsUrl ? [{ run: tryLive({ wsUrl: plainWs, WS }), fix: `wsUrl: '${plainWs}',   (LIVE in ${CONFIG}: the Constrained path is refused)` }] : [],
  });

  list.push({
    name: 'python3 -I with the RLM REPL',
    local: true,
    run: async () => {
      const repl = await openRepl('x'.repeat(1234));
      try {
        const { output, error } = await repl.run('print(len(GUIDE_TEXT))');
        if (error || output.trim() !== '1234') throw new Error(error || `printed ${JSON.stringify(output)}`);
      } finally {
        await repl.close();
      }
    },
    fix: 'install python3 and put it on PATH (the Dockerfile installs it for Cloud Run)',
  });
  return list;
}

const why = (e) => String(e?.detail || e?.message || e).slice(0, 300);

export async function runChecks({ apiKey, fetch = globalThis.fetch, out = console.log, list = checks() }) {
  if (!apiKey) {
    out('FAILED  GEMINI_API_KEY is empty');
    out('        FIX: GEMINI_API_KEY=<your key>   (in .env, or the GEMINI_API_KEY env var)');
    return 1;
  }
  let failed = 0;
  for (const c of list) {
    try {
      await c.run(createGemini({ apiKey, fetch }));
      out(`OK      ${c.name}`);
      continue;
    } catch (e) {
      out(`FAILED  ${c.name}: ${why(e)}`);
    }
    let fix = c.fix;
    for (const alt of c.alts ?? []) {
      try {
        await (alt.run ?? c.run)(createGemini({ apiKey, fetch, api: { ...API, ...alt.api } }));
        fix = alt.fix;
        break;
      } catch {}
    }
    out(`        FIX: ${fix}`);
    if (!c.optional) failed++;
  }
  out(failed ? `${failed} FAILED` : 'ALL OK');
  return failed;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { readKey } = await import('./key.js');
  process.exitCode = (await runChecks({ apiKey: readKey() })) ? 1 : 0;
}
