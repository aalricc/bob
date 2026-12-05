import test from 'node:test';
import assert from 'node:assert/strict';
import { base64ToFloat32, createLive, int16ToBase64, rateOf, route, toolResponse, toPcm16 } from './live.js';

test('toPcm16: 48 kHz float32 → 16 kHz int16, clipped and scaled', () => {
  const input = new Float32Array(4800).fill(0.5);
  input.set([1, 1, 1, -1, -1, -1, 2, 2, 2]); // full scale, negative full scale, clipped
  const out = toPcm16(input, 48000);
  assert.equal(out.length, 1600); // 100 ms
  assert.deepEqual([...out.slice(0, 4)], [32767, -32768, 32767, 16384]);
});

test('toPcm16: 44.1 kHz averages windows and stays in range', () => {
  const input = Float32Array.from({ length: 4410 }, (_, i) => Math.sin(i / 10));
  const out = toPcm16(input, 44100);
  assert.equal(out.length, 1600);
  assert.ok(out.every((v) => v >= -32768 && v <= 32767));
});

test('int16ToBase64 is little-endian, and base64ToFloat32 reverses it', () => {
  const b64 = int16ToBase64(Int16Array.from([1, -2, 0x1234]));
  assert.deepEqual([...Buffer.from(b64, 'base64')], [0x01, 0x00, 0xfe, 0xff, 0x34, 0x12]);
  const back = base64ToFloat32(b64);
  assert.deepEqual([...back].map((v) => Math.round(v * 0x8000)), [1, -2, 0x1234]);
  assert.equal(rateOf('audio/pcm;rate=24000'), 24000);
  assert.equal(rateOf(undefined), 24000);
});

test('route: each server message part reaches its handler', () => {
  const got = [];
  const h = new Proxy({}, { get: (_, k) => (...a) => got.push([k, ...a]) });
  route({ setupComplete: {} }, h);
  route({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'AAA=', mimeType: 'audio/pcm;rate=24000' } }] }, outputTranscription: { text: 'Press ' } } }, h);
  route({ serverContent: { interrupted: true, inputTranscription: { text: 'how ah' }, turnComplete: true } }, h);
  route({ toolCall: { functionCalls: [{ id: 'c1', name: 'next_step', args: { question: 'q' } }] } }, h);
  route({ toolCallCancellation: { ids: ['c1'] } }, h);
  route({ sessionResumptionUpdate: { newHandle: 'H1', resumable: true } }, h);
  route({ goAway: { timeLeft: '5s' } }, h);
  assert.deepEqual(got.map((g) => g[0]), ['ready', 'audio', 'said', 'interrupted', 'heard', 'turnComplete', 'toolCall', 'cancel', 'handle', 'goAway']);
  assert.deepEqual(got[1], ['audio', 'AAA=', 'audio/pcm;rate=24000']);
  assert.deepEqual(got[6][1], { id: 'c1', name: 'next_step', args: { question: 'q' } });
});

test('toolResponse maps a /api/bob reply', () => {
  const r = toolResponse({ id: 'c1', name: 'next_step' }, { status: 'step', step_number: 2, instruction_text: 'Press 7.', message: '' });
  assert.deepEqual(r, { toolResponse: { functionResponses: [{ id: 'c1', name: 'next_step', response: { status: 'step', step_number: 2, instruction: 'Press 7.', message: '', scheduling: 'WHEN_IDLE' } }] } });
  assert.equal(toolResponse({ id: 'x', name: 'y' }, undefined).toolResponse.functionResponses[0].response.status, 'error');
});

// A fake Live socket: answers setup with setupComplete, records what the phone sends.
function fakeWs(opts = {}) {
  const sockets = [];
  class FakeWS {
    constructor(url) { this.url = url; this.sent = []; this.readyState = 0; sockets.push(this); setTimeout(() => { this.readyState = 1; this.onopen?.(); if (opts.noSetupNeeded) this.emit({ setupComplete: {} }); }); }
    send(d) {
      const m = JSON.parse(d);
      this.sent.push(m);
      if (m.setup) setTimeout(() => (opts.refuseSetup ? this.close(1007, 'bad setup') : this.emit({ setupComplete: {} })));
    }
    emit(msg) { this.onmessage?.({ data: JSON.stringify(msg) }); }
    close(code = 1000, reason = '') { this.readyState = 3; setTimeout(() => this.onclose?.({ code, reason })); }
  }
  return { FakeWS, sockets };
}

function harness(opts = {}) {
  const { FakeWS, sockets } = fakeWs(opts);
  const ui = { log: [], heard: (t) => ui.log.push(['heard', t]), said: (t) => ui.log.push(['said', t]), state: (on) => ui.log.push(['state', on]), trace: (r) => ui.log.push(['trace', r.status, r.note]), stopped: () => ui.log.push(['stopped']) };
  const played = [];
  let tokens = 0;
  const live = createLive({
    fetch: async () => (opts.noToken ? { ok: false, status: 404 } : { ok: true, json: async () => ({ token: `t${++tokens}`, wsUrl: 'wss://x/live', model: 'gemini-4-live' }) }),
    WebSocket: FakeWS,
    openMic: async (onChunk) => { onChunk('PCM='); return () => played.push('mic-stopped'); },
    player: { play: (b) => played.push(b), clear: () => played.push('clear') },
    frame: () => '',
    tools: opts.tools ?? { next_step: async ({ question }) => ({ status: 'step', step_number: 1, instruction_text: `Do ${question}`, message: '' }) },
    ui,
    connectMs: 100,
  });
  return { live, sockets, ui, played, tokens: () => tokens };
}
const tick = () => new Promise((r) => setTimeout(r, 5));

test('start: token → socket with access_token → setup first → mic audio flows', async () => {
  const t = harness();
  await t.live.start();
  const ws = t.sockets[0];
  assert.equal(ws.url, 'wss://x/live?access_token=t1');
  assert.deepEqual(ws.sent[0], { setup: { model: 'models/gemini-4-live' } });
  assert.deepEqual(ws.sent[1], { realtimeInput: { audio: { data: 'PCM=', mimeType: 'audio/pcm;rate=16000' } } });
  assert.ok(t.ui.log.some((l) => l[0] === 'state' && l[1] === true));
  t.live.stop();
});

test('a toolCall runs the tool and sends its toolResponse; a cancelled call sends nothing', async () => {
  let release;
  const t = harness({ tools: {
    next_step: async ({ question }) => ({ status: 'step', step_number: 1, instruction_text: `Do ${question}`, message: '' }),
    check_in: () => new Promise((r) => (release = () => r({ status: 'done', message: 'All done.' }))),
  } });
  await t.live.start();
  const ws = t.sockets[0];
  ws.emit({ toolCall: { functionCalls: [{ id: 'c1', name: 'next_step', args: { question: 'graph' } }] } });
  await tick();
  assert.deepEqual(ws.sent.at(-1).toolResponse.functionResponses[0], { id: 'c1', name: 'next_step', response: { status: 'step', step_number: 1, instruction: 'Do graph', message: '', scheduling: 'WHEN_IDLE' } });
  const before = ws.sent.length;
  ws.emit({ toolCall: { functionCalls: [{ id: 'c2', name: 'check_in', args: {} }] } });
  ws.emit({ toolCallCancellation: { ids: ['c2'] } });
  await tick(); // the tool is now running
  release();
  await tick();
  assert.equal(ws.sent.length, before, 'no answer for a cancelled call');
  t.live.stop();
});

test('audio plays, barge-in clears, transcripts accumulate per turn', async () => {
  const t = harness();
  await t.live.start();
  const ws = t.sockets[0];
  ws.emit({ serverContent: { modelTurn: { parts: [{ inlineData: { data: 'A1', mimeType: 'audio/pcm;rate=24000' } }] }, outputTranscription: { text: 'Press the ' } } });
  ws.emit({ serverContent: { outputTranscription: { text: 'seven key.' } } });
  ws.emit({ serverContent: { interrupted: true } });
  await tick();
  assert.deepEqual(t.played.slice(0, 2), ['A1', 'clear']);
  assert.deepEqual(t.ui.log.filter((l) => l[0] === 'said').at(-1), ['said', 'Press the seven key.']);
  ws.emit({ serverContent: { turnComplete: true } });
  ws.emit({ serverContent: { inputTranscription: { text: 'ok done' } } });
  await tick();
  assert.deepEqual(t.ui.log.filter((l) => l[0] === 'heard').at(-1), ['heard', 'ok done']);
  t.live.stop();
});

test('goAway reconnects with a fresh token and the resumption handle', async () => {
  const t = harness();
  await t.live.start();
  t.sockets[0].emit({ sessionResumptionUpdate: { newHandle: 'H9' } });
  t.sockets[0].emit({ goAway: { timeLeft: '5s' } });
  await tick();
  await tick();
  assert.equal(t.sockets.length, 2);
  assert.equal(t.sockets[1].url, 'wss://x/live?access_token=t2');
  assert.deepEqual(t.sockets[1].sent[0], { setup: { model: 'models/gemini-4-live', sessionResumption: { handle: 'H9' } } });
  assert.ok(t.live.on);
  t.live.stop();
});

test('setup refused → one retry with no setup message', async () => {
  const t = harness({ refuseSetup: true, noSetupNeeded: false });
  await assert.rejects(t.live.start());
  assert.equal(t.sockets.length, 2);
  assert.deepEqual(t.sockets[1].sent, []);
  assert.ok(t.ui.log.some((l) => l[0] === 'trace' && /without a setup message/.test(l[2])));
});

test('no token (no Live on the server) → start rejects, so the phone falls back', async () => {
  const t = harness({ noToken: true });
  await assert.rejects(t.live.start(), /live token: HTTP 404/);
  assert.equal(t.live.on, false);
});
