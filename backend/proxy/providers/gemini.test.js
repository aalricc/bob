import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGemini } from './gemini.js';

const KEY = 'secret-key-123';
const ok = (content) => ({ ok: true, status: 200, json: async () => ({ status: 'completed', steps: [{ type: 'model_output', content }] }) });

test('send builds the Interactions body: blocks, thinking level, schema, search tools, store false', async () => {
  let sent;
  const g = createGemini({ apiKey: KEY, fetch: async (url, init) => ((sent = { url, init }), ok([{ type: 'text', text: '{"a":1}', annotations: [{ type: 'url_citation', url: 'https://x' }] }])) });
  const r = await g.send({ route: 'fetch', model: 'gemini-4-neon', level: 'low', system: 'S', parts: [{ text: 'hi' }, { image: 'IMG' }, { video: 'https://youtu.be/abcdef' }, { audio: 'AUD', mime: 'audio/webm' }], schema: { type: 'object' }, search: true });
  const body = JSON.parse(sent.init.body);
  assert.equal(sent.init.headers['x-goog-api-key'], KEY);
  assert.deepEqual(body.input, [{ type: 'text', text: 'hi' }, { type: 'image', data: 'IMG', mime_type: 'image/jpeg' }, { type: 'video', uri: 'https://youtu.be/abcdef' }, { type: 'audio', data: 'AUD', mime_type: 'audio/webm' }]);
  assert.equal(body.generation_config.thinking_level, 'low');
  assert.deepEqual(body.tools, [{ type: 'google_search' }, { type: 'url_context' }]);
  assert.equal(body.store, false);
  assert.deepEqual(r, { text: '{"a":1}', citations: [{ url: 'https://x', title: '' }] });
});

test('errors are mapped and the key is scrubbed', async () => {
  const fail = (status, message) => createGemini({ apiKey: KEY, fetch: async () => ({ ok: false, status, json: async () => ({ error: { code: 'x', message } }) }) });
  const req = { route: 'spot', model: 'm', level: 'low', parts: [], schema: {} };
  await assert.rejects(fail(404, 'no').send(req), { code: 'model_rejected' });
  await assert.rejects(fail(429, 'busy').send(req), { code: 'rate_limited' });
  await assert.rejects(fail(500, `bad ${KEY}`).send(req), (e) => e.code === 'upstream' && !e.detail.includes(KEY));
  await assert.rejects(createGemini({ apiKey: '' }).send(req), { code: 'no_key' });
});

test('speak returns the WAV bytes from the audio block', async () => {
  let body;
  const g = createGemini({ apiKey: KEY, fetch: async (u, init) => ((body = JSON.parse(init.body)), ok([{ type: 'audio', data: Buffer.from('RIFF').toString('base64'), mime_type: 'audio/wav' }])) });
  const { audio, mime } = await g.speak('Press ON.');
  assert.equal(audio.toString(), 'RIFF');
  assert.equal(mime, 'audio/wav');
  assert.equal(body.model, 'gemini-3.8-flash-tts');
  assert.deepEqual(body.response_format, { type: 'audio' });
});

test('designVoice posts a prompted voice with the Singapore description; speak uses the designed id', async () => {
  const sent = [];
  const g = createGemini({ apiKey: KEY, fetch: async (url, init) => (sent.push({ url, body: JSON.parse(init.body) }), url.endsWith('/voices') ? { ok: true, status: 200, json: async () => ({ id: 'voice_abc' }) } : ok([{ type: 'audio', data: 'UklGRg==' }])) });
  assert.equal(await g.designVoice(), 'voice_abc');
  assert.equal(sent[0].url, 'https://generativelanguage.googleapis.com/v1beta/voices');
  assert.equal(sent[0].body.voice.type, 'prompted');
  assert.equal(sent[0].body.voice.language_code, 'en-SG');
  assert.match(sent[0].body.voice.prompted.input, /Singapore English accent/);
  await g.speak('Press ON.', { voiceId: 'voice_abc' });
  assert.deepEqual(sent[1].body.generation_config.speech_config, [{ voice: 'voice_abc' }]);
});
