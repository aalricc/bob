import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createScripted } from '../tests/fixtures/scripted-provider.js';
import { createServer } from './server.js';

async function start(script) {
  const provider = createScripted(script);
  const server = createServer({ provider, guidesDir: await mkdtemp(join(tmpdir(), 'bob-srv-')) });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { provider, base, close: () => new Promise((r) => server.close(r)) };
}

test('health, static phone files, and no escape from phone/', async () => {
  const s = await start({});
  try {
    assert.deepEqual(await (await fetch(`${s.base}/api/health`)).json(), { ok: true, provider: 'fixture' });
    assert.deepEqual(await (await fetch(`${s.base}/healthz`)).json(), { status: 'ok' });
    const page = await fetch(`${s.base}/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    assert.equal((await fetch(`${s.base}/%2e%2e/package.json`)).status, 404);
    assert.equal((await fetch(`${s.base}/..%2fbackend%2fserver.js`)).status, 404);
  } finally {
    await s.close();
  }
});

test('POST /api/bob answers in the reply shape; bad JSON is a 400', async () => {
  const s = await start({ spot: { device_id: 'x_1', make: '', model: '', screen_state: '', identified: false } });
  try {
    const r = await (await fetch(`${s.base}/api/bob`, { method: 'POST', body: JSON.stringify({ action: 'ask', image: 'AAAA' }) })).json();
    assert.equal(r.status, 'need_photo');
    assert.deepEqual(Object.keys(r).sort(), ['arrow_direction', 'diagram', 'instruction_text', 'marks', 'message', 'session_id', 'source_badge', 'status', 'step_number', 'target_box', 'trace']);
    assert.equal((await fetch(`${s.base}/api/bob`, { method: 'POST', body: '{nope' })).status, 400);
  } finally {
    await s.close();
  }
});

test('/api/speak returns audio; /api/listen sends the clip to the listen route and returns text', async () => {
  const s = await start({ listen: { text: 'how do I turn it on' } });
  try {
    const audio = await fetch(`${s.base}/api/speak`, { method: 'POST', body: JSON.stringify({ text: 'Press ON.' }) });
    assert.equal(audio.status, 200);
    assert.equal(audio.headers.get('content-type'), 'audio/wav');
    const heard = await fetch(`${s.base}/api/listen`, { method: 'POST', headers: { 'Content-Type': 'audio/webm;codecs=opus' }, body: Buffer.from('fake') });
    assert.deepEqual(await heard.json(), { text: 'how do I turn it on' });
    const sent = s.provider.calls.find((c) => c.route === 'listen');
    assert.deepEqual(sent.parts[0], { audio: Buffer.from('fake').toString('base64'), mime: 'audio/webm' });
    assert.equal((await fetch(`${s.base}/api/listen`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'x' })).status, 400);
  } finally {
    await s.close();
  }
});

test('POST /api/live-token returns a token and the Live socket URL, never the key', async () => {
  const s = await start({});
  try {
    const r = await (await fetch(`${s.base}/api/live-token`, { method: 'POST' })).json();
    assert.deepEqual(r, { token: 'auth_tokens/fixture-token', wsUrl: 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained', model: 'gemini-4-live' });
  } finally {
    await s.close();
  }
});
