// npm start: serve BoB on PORT (default 8080). npm run phone: the same, plus a cloudflared https tunnel for phones.
import { spawn } from 'node:child_process';
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from '../backend/server.js';
import { createGemini } from '../backend/proxy/providers/gemini.js';
import { readKey } from './key.js';

// One stray rejection in a background job must not take the server down: Node 22 exits on it, and every session (in memory) is lost.
process.on('unhandledRejection', (e) => console.log(`[bob] [server] unhandled rejection: ${e?.code ?? e?.message ?? e}`));
process.on('uncaughtException', (e) => console.log(`[bob] [server] uncaught exception: ${e?.code ?? e?.message ?? e}`));

const port = Number(process.env.PORT ?? 8080);
// guides_seed/ ships the TI-84 picture, its button boxes and manual, so a fresh checkout or a new deploy never redraws it.
// Always copied over the cache: the seed is the source of truth for these files (the picture and its boxes are a pair).
const guidesDir = process.env.GUIDES_DIR ?? 'guides_cache';
const seed = new URL('../guides_seed/', import.meta.url);
await mkdir(guidesDir, { recursive: true });
for (const f of await readdir(seed).catch(() => [])) await copyFile(new URL(f, seed), join(guidesDir, f)).catch(() => {});

const provider = createGemini({ apiKey: readKey() });
createServer({ provider, guidesDir }).listen(port, '0.0.0.0', () => {
  console.log(`[bob] [server] listening on http://localhost:${port}`);
});

if (process.argv.includes('--tunnel')) {
  // Phones need https for the camera; a quick cloudflared tunnel gives one with no account.
  const tunnel = spawn('cloudflared', ['tunnel', '--url', `http://localhost:${port}`], { stdio: ['ignore', 'pipe', 'pipe'] });
  let shown = false;
  const scan = (chunk) => {
    const url = !shown && String(chunk).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (url) {
      shown = true;
      console.log(`[bob] [tunnel] open this on the phone: ${url[0]}`);
    }
  };
  tunnel.stdout.on('data', scan);
  tunnel.stderr.on('data', scan);
  tunnel.on('error', (e) => console.log(`[bob] [tunnel] cloudflared did not start (${e.code}). Install it: brew install cloudflared`));
  process.on('exit', () => tunnel.kill());
}
