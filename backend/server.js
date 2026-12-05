// One process: the phone/ files, GET /api/health and POST /api/bob (+ /api/speak, /api/listen for Gemini voice).
import { createServer as createHttp } from 'node:http';
import { readdir, readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BobError } from './contracts/errors.js';
import { log } from './contracts/log.js';
import { createProxy } from './proxy/index.js';
import { createSessions } from './session/index.js';
import { createVoice } from './voice/index.js';
import { readImage } from './diagram/index.js';

const PHONE = fileURLToPath(new URL('../phone/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
const MAX_BODY = 1_000_000;

async function readBody(req, max = MAX_BODY) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > max) throw new BobError('bad_request', 'body too large', { component: 'server' });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export function createServer({ provider, guidesDir = 'guides_cache', voiceId = process.env.BOB_VOICE_ID ?? '' } = {}) {
  const { callModel } = createProxy({ provider });
  const voice = createVoice({ provider, callModel, guidesDir, pinned: voiceId.trim() });
  const { handle } = createSessions({ callModel, guidesDir, draw: provider.draw, speak: voice && ((text) => voice.speak(text)) });

  return createHttp(async (req, res) => {
    const json = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    try {
      const url = new URL(req.url, 'http://x');
      if (req.method === 'GET' && url.pathname === '/api/health') {
        // What is cached, so a tester can see the manual and picture survive a redeploy (GUIDES_DIR must be the bucket).
        const files = await readdir(guidesDir).catch(() => []);
        const ids = (ext) => files.filter((f) => f.endsWith(ext)).map((f) => f.slice(0, -ext.length));
        return json(200, { ok: true, provider: provider.name, cache: { dir: guidesDir, manuals: ids('.txt'), pictures: ids('.diagram.jpg') } });
      }
      if (req.method === 'GET' && url.pathname === '/healthz') return json(200, { status: 'ok' }); // Cloud Run workshop check
      if (req.method === 'POST' && url.pathname === '/api/bob') {
        let body;
        try {
          body = JSON.parse(await readBody(req));
        } catch (e) {
          throw e instanceof BobError ? e : new BobError('bad_request', 'body is not JSON', { component: 'server' });
        }
        return json(200, await handle(body));
      }
      if (req.method === 'POST' && voice && url.pathname === '/api/speak') {
        const text = String(JSON.parse(await readBody(req, 10_000)).text ?? '').trim().slice(0, 400);
        if (!text) throw new BobError('bad_request', 'nothing to say', { component: 'speak' });
        const { audio, mime } = await voice.speak(text);
        res.writeHead(200, { 'Content-Type': mime });
        return res.end(audio);
      }
      if (req.method === 'POST' && voice && url.pathname === '/api/listen') {
        const audio = await readBody(req, 2_000_000);
        return json(200, { text: await voice.listen(audio, req.headers['content-type'] ?? '') });
      }
      if (req.method !== 'GET') return json(404, { error: 'not found' });
      const pic = url.pathname.match(/^\/api\/diagram\/([a-z0-9_]{3,60})\.jpg$/); // the id pattern is ID_RE
      if (pic) {
        const file = await readImage(guidesDir, pic[1], url.searchParams.get('v') ?? 'front');
        if (!file) return json(404, { error: 'not found' });
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-cache' });
        return res.end(file);
      }

      // Static files from phone/ only; normalize + prefix check stops ../ escapes.
      const path = normalize(join(PHONE, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)));
      if (!path.startsWith(PHONE)) return json(404, { error: 'not found' });
      const file = await readFile(path).catch(() => null);
      if (!file) return json(404, { error: 'not found' });
      res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(file);
    } catch (e) {
      const err = e instanceof BobError ? e : new BobError('upstream', e.message, { component: 'server' });
      log('server', err.stage, `${err.code}: ${err.detail}`);
      json(err.code === 'bad_request' ? 400 : 502, { error: err.userMessage, code: err.code });
    }
  });
}
