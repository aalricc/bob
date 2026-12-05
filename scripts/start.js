// npm start: serve BoB on PORT (default 8080). npm run phone: the same, plus a cloudflared https tunnel for phones.
import { spawn } from 'node:child_process';
import { createServer } from '../backend/server.js';
import { createGemini } from '../backend/proxy/providers/gemini.js';
import { readKey } from './key.js';

const port = Number(process.env.PORT ?? 8080);
const provider = createGemini({ apiKey: readKey() });
createServer({ provider, guidesDir: process.env.GUIDES_DIR ?? 'guides_cache' }).listen(port, '0.0.0.0', () => {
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
