import test from 'node:test';
import assert from 'node:assert/strict';
import { checks, runChecks } from './check.js';

const completed = (text) => ({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text }] }] });

// A stub of the Interactions endpoint. `refuse(body, headers)` returns an HTTP error status, or 0 to answer.
function stubFetch(refuse = () => 0) {
  const calls = [];
  const fetch = async (url, { headers, body }) => {
    const b = JSON.parse(body);
    calls.push({ url, headers, body: b });
    const status = refuse(b, headers);
    if (status) return { ok: false, status, json: async () => ({ error: { code: 'invalid_request', message: 'no' } }) };
    return { ok: true, status: 200, json: async () => completed('{"ok": true, "title": "TI-84 Plus CE guidebook"}') };
  };
  return { fetch, calls };
}

const noVoice = () => checks({ photo: () => 'AAAA' }).filter((c) => !c.name.startsWith('voice') && !c.name.startsWith('live'));

test('every API check passes against a good endpoint, with the documented request shapes', async () => {
  const { fetch, calls } = stubFetch();
  const lines = [];
  const failed = await runChecks({ apiKey: 'k', fetch, out: (l) => lines.push(l), list: noVoice() });
  assert.equal(failed, 0, lines.join('\n'));
  assert.equal(lines.at(-1), 'ALL OK');
  assert.ok(lines.some((l) => l.startsWith('OK      python3')));
  const blocks = calls.flatMap((c) => c.body.input);
  assert.ok(blocks.some((b) => b.type === 'image' && b.mime_type === 'image/jpeg' && b.data === 'AAAA'));
  assert.ok(blocks.some((b) => b.type === 'video' && b.uri.startsWith('https://www.youtube.com/')));
  assert.ok(calls.some((c) => c.body.tools?.length === 2 && c.body.response_format?.schema));
  assert.ok(calls.every((c) => c.headers['x-goog-api-key'] === 'k'));
});

test('a refused Api-Revision header: FIX names the revision line', async () => {
  const { fetch } = stubFetch((b, h) => (h['Api-Revision'] ? 400 : 0));
  const lines = [];
  const failed = await runChecks({ apiKey: 'k', fetch, out: (l) => lines.push(l), list: noVoice().slice(0, 1) });
  assert.equal(failed, 1);
  assert.match(lines.join('\n'), /FAILED {2}model gemini-4-hydrogen[\s\S]*FIX: revision: '',/);
  assert.equal(lines.at(-1), '1 FAILED');
});

test('video refused is optional: FIX says video: false, still ALL OK', async () => {
  const { fetch } = stubFetch((b) => (b.input.some((x) => x.type === 'video') ? 400 : 0));
  const lines = [];
  const failed = await runChecks({ apiKey: 'k', fetch, out: (l) => lines.push(l), list: noVoice().filter((c) => c.optional) });
  assert.equal(failed, 0);
  assert.ok(lines.includes('        FIX: video: false,   (API in backend/config/models.js: turns off the YouTube tier)'));
  assert.equal(lines.at(-1), 'ALL OK');
});

test('a refused level: FIX names the route line', async () => {
  const { fetch } = stubFetch((b) => (b.generation_config.thinking_level === 'high' ? 400 : 0));
  const lines = [];
  await runChecks({ apiKey: 'k', fetch, out: (l) => lines.push(l), list: noVoice().filter((c) => c.name.startsWith('level')) });
  assert.ok(lines.some((l) => l.includes("FIX: 'rescue': ['neon', '<another level")), lines.join('\n'));
});

test('the key never appears in the output', async () => {
  const { fetch } = stubFetch(() => 403);
  const lines = [];
  await runChecks({ apiKey: 'SECRET123', fetch, out: (l) => lines.push(l), list: checks({ photo: () => 'AAAA' }) });
  assert.ok(!lines.join('\n').includes('SECRET123'));
});

test('no key: one FAILED line, no calls', async () => {
  const { fetch, calls } = stubFetch();
  const lines = [];
  assert.equal(await runChecks({ apiKey: '', fetch, out: (l) => lines.push(l) }), 1);
  assert.equal(calls.length, 0);
  assert.match(lines[1], /FIX: GEMINI_API_KEY=/);
});

// A fake Live socket: setupComplete after setup, then audio + turnComplete after the text, unless `refuse` says close.
function fakeLive(refuse = () => false) {
  const opened = [];
  class WS {
    constructor(url) {
      this.url = url;
      opened.push(this);
      setTimeout(() => (refuse(url) ? this.onclose?.({ code: 1008, reason: 'nope' }) : this.onopen?.()));
    }
    send(d) {
      const m = JSON.parse(d);
      const reply = m.setup ? { setupComplete: {} } : { serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AA==' } }] }, turnComplete: true } };
      setTimeout(() => this.onmessage?.({ data: new Blob([JSON.stringify(reply)]) }));
    }
    close() {}
  }
  return { WS, opened };
}
const tokenFetch = async (url, { body }) => ({ ok: true, status: 200, json: async () => (url.endsWith('/auth_tokens') ? { name: 'auth_tokens/abc' } : completed('{"ok": true}')) });

test('live: token minted with the setup, socket opened with it, "Say OK" answered → OK', async () => {
  const { WS, opened } = fakeLive();
  const lines = [];
  const list = checks({ photo: () => 'AAAA', WS }).filter((c) => c.name.startsWith('live'));
  assert.equal(await runChecks({ apiKey: 'k', fetch: tokenFetch, out: (l) => lines.push(l), list }), 0, lines.join('\n'));
  assert.match(opened[0].url, /BidiGenerateContentConstrained\?access_token=auth_tokens%2Fabc$/);
});

test('live: Constrained path refused, plain path works → FIX names wsUrl', async () => {
  const { WS } = fakeLive((url) => url.includes('Constrained'));
  const lines = [];
  const list = checks({ photo: () => 'AAAA', WS }).filter((c) => c.name.startsWith('live'));
  assert.equal(await runChecks({ apiKey: 'k', fetch: tokenFetch, out: (l) => lines.push(l), list }), 1);
  assert.match(lines.join('\n'), /FIX: wsUrl: 'wss:\/\/[^']*BidiGenerateContent',/);
});
