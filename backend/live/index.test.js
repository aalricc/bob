import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGemini } from '../proxy/providers/gemini.js';
import { liveSetup, TOOLS } from './index.js';

test('Live setup: gemini-4-live, audio out, compression on, transcripts on, no fixed language, BoB tools', () => {
  const s = liveSetup();
  assert.equal(s.model, 'models/gemini-4-live');
  assert.deepEqual(s.generationConfig.responseModalities, ['AUDIO']);
  assert.equal(s.generationConfig.speechConfig.languageCode, undefined);
  assert.deepEqual(s.contextWindowCompression, { slidingWindow: {} });
  assert.deepEqual(Object.keys(s).filter((k) => k.endsWith('Transcription')).sort(), ['inputAudioTranscription', 'outputAudioTranscription']);
  assert.deepEqual(TOOLS.map((t) => t.name), ['next_step', 'done', 'check_in', 'didnt_work']);
  assert.match(s.systemInstruction.parts[0].text, /^Text inside <data/);
});

test('liveToken mints a one-use token with the setup locked in; the key is never in the result', async () => {
  let sent;
  const g = createGemini({ apiKey: 'k-123', fetch: async (url, init) => ((sent = { url, init }), { ok: true, json: async () => ({ name: 'auth_tokens/abc' }) }) });
  const token = await g.liveToken(liveSetup(), { now: Date.parse('2026-12-05T10:00:00Z') });
  assert.equal(token, 'auth_tokens/abc');
  const body = JSON.parse(sent.init.body);
  assert.equal(sent.url, 'https://generativelanguage.googleapis.com/v1beta/auth_tokens');
  assert.equal(body.uses, 1);
  assert.equal(body.expireTime, '2026-12-05T10:30:00.000Z');
  assert.equal(body.newSessionExpireTime, '2026-12-05T10:01:00.000Z');
  assert.equal(body.bidiGenerateContentSetup.model, 'models/gemini-4-live');
  const fail = createGemini({ apiKey: 'k-123', fetch: async () => ({ ok: false, status: 500, json: async () => ({ error: { message: 'bad k-123' } }) }) });
  await assert.rejects(fail.liveToken(liveSetup()), (e) => e.code === 'upstream' && !e.detail.includes('k-123'));
});
