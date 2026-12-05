// Gemini 4 Live in the browser: mic + camera in, voice out, and BoB's tools run through the same code as the buttons.
// Wire format: aistudio.google.com/docs/api/live (read 2026-12-05). The setup is locked inside the token from POST /api/live-token; no key on the phone.

// --- audio helpers (pure; tested in live.test.js) ---

/**
 * Float32 mono at `fromRate` → Int16 at `toRate` by averaging each window (a cheap low-pass, enough for speech).
 * shortcut: a fractional sample at the end of each chunk is dropped; use a proper resampler if audio quality ever matters.
 */
export function toPcm16(input, fromRate, toRate = 16000) {
  const ratio = fromRate / toRate;
  const n = Math.floor(input.length / ratio);
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = a; j < b; j++) sum += input[j];
    const s = Math.max(-1, Math.min(1, sum / (b - a)));
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out;
}

/** Int16 samples → base64 of little-endian bytes (what Live expects for audio/pcm). */
export function int16ToBase64(samples) {
  const view = new DataView(new ArrayBuffer(samples.length * 2));
  samples.forEach((v, i) => view.setInt16(i * 2, v, true));
  const bytes = new Uint8Array(view.buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** base64 little-endian 16-bit PCM → Float32 in [-1, 1] for an AudioBuffer. */
export function base64ToFloat32(b64) {
  const bin = atob(b64);
  const view = new DataView(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) view.setUint8(i, bin.charCodeAt(i));
  const out = new Float32Array(Math.floor(bin.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true) / 0x8000;
  return out;
}

export const rateOf = (mime, fallback = 24000) => Number(/rate=(\d+)/.exec(mime ?? '')?.[1] ?? fallback);

/** WebSocket data may arrive as text, a Blob or bytes; Live sends JSON either way. */
export async function asText(data) {
  if (typeof data === 'string') return data;
  if (typeof data?.text === 'function') return data.text();
  return new TextDecoder().decode(data);
}

// --- messages (pure; tested) ---

/** One server message → the matching handler calls. Unknown parts are ignored. */
export function route(msg, h) {
  if (msg.setupComplete) h.ready?.();
  const sc = msg.serverContent;
  if (sc) {
    if (sc.interrupted) h.interrupted?.();
    for (const p of sc.modelTurn?.parts ?? []) if (p.inlineData?.data) h.audio?.(p.inlineData.data, p.inlineData.mimeType);
    if (sc.inputTranscription?.text) h.heard?.(sc.inputTranscription.text);
    if (sc.outputTranscription?.text) h.said?.(sc.outputTranscription.text);
    if (sc.turnComplete) h.turnComplete?.();
  }
  for (const fc of msg.toolCall?.functionCalls ?? []) h.toolCall?.(fc);
  if (msg.toolCallCancellation?.ids) h.cancel?.(msg.toolCallCancellation.ids);
  if (msg.sessionResumptionUpdate?.newHandle) h.handle?.(msg.sessionResumptionUpdate.newHandle);
  if (msg.goAway) h.goAway?.(msg.goAway.timeLeft);
}

/** A /api/bob reply → the tool answer Live reads out. */
export function toolResponse(fc, r) {
  return {
    toolResponse: {
      functionResponses: [{
        id: fc.id,
        name: fc.name,
        response: {
          status: r?.status ?? 'error',
          step_number: r?.step_number ?? 0,
          instruction: r?.instruction_text ?? '',
          message: r?.message ?? '',
          scheduling: 'WHEN_IDLE', // say it once the current sentence ends
        },
      }],
    },
  };
}

// --- browser audio ---

/** Mic → 16 kHz PCM base64 chunks of ~100 ms. Returns a stop function. */
export async function openMic(onChunk) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  const ctx = new AudioContext();
  try {
    await ctx.audioWorklet.addModule(new URL('./pcm-worklet.js', import.meta.url));
  } catch (e) {
    stream.getTracks().forEach((t) => t.stop());
    ctx.close();
    throw e;
  }
  const node = new AudioWorkletNode(ctx, 'pcm-capture');
  const sink = ctx.createGain();
  sink.gain.value = 0; // the worklet must be pulled by the graph, but the mic must not be heard
  ctx.createMediaStreamSource(stream).connect(node).connect(sink).connect(ctx.destination);
  const target = ctx.sampleRate / 10;
  let parts = [], n = 0;
  node.port.onmessage = (e) => {
    parts.push(e.data);
    n += e.data.length;
    if (n < target) return;
    const all = new Float32Array(n);
    let o = 0;
    for (const p of parts) all.set(p, (o += p.length) - p.length);
    parts = [];
    n = 0;
    onChunk(int16ToBase64(toPcm16(all, ctx.sampleRate)));
  };
  return () => {
    stream.getTracks().forEach((t) => t.stop());
    ctx.close();
  };
}

/** Gapless playback of Live's PCM, with barge-in (clear) and mute. */
export function createPlayer(ctx = new AudioContext()) {
  const gain = ctx.createGain();
  gain.connect(ctx.destination);
  const playing = new Set();
  let next = 0;
  return {
    play(b64, mime) {
      const samples = base64ToFloat32(b64);
      if (!samples.length) return;
      const buf = ctx.createBuffer(1, samples.length, rateOf(mime));
      buf.copyToChannel(samples, 0);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(gain);
      next = Math.max(next, ctx.currentTime + 0.03);
      src.start(next);
      next += buf.duration;
      playing.add(src);
      src.onended = () => playing.delete(src);
    },
    clear() {
      for (const s of playing) try { s.stop(); } catch {}
      playing.clear();
      next = 0;
    },
    mute(on) { gain.gain.value = on ? 0 : 1; },
    close() { this.clear(); ctx.close(); },
  };
}

// --- the session ---

/**
 * deps: { fetch, WebSocket, openMic(onChunk) → stop, player {play, clear}, frame() → b64 JPEG or '',
 *         tools {next_step, done, check_in, didnt_work}(args) → /api/bob reply,
 *         ui {heard(text), said(text), state(on), trace(row), stopped()}, now() }
 */
export function createLive(deps) {
  const { ui } = deps;
  const now = deps.now ?? (() => Date.now());
  const connectMs = deps.connectMs ?? 10000;
  let ws = null, on = false, resumeHandle = '', reconnecting = false, stopMic = null, timer = null;
  let heard = '', said = '';
  const cancelled = new Set();

  const send = (obj) => ws?.readyState === 1 && ws.send(JSON.stringify(obj));

  async function runTool(fc) {
    const t0 = now();
    const fn = deps.tools[fc.name];
    let reply;
    try {
      reply = fn ? await fn(fc.args ?? {}) : { status: 'error', message: `unknown tool ${fc.name}` };
    } catch (e) {
      reply = { status: 'error', message: String(e?.message ?? e) };
    }
    ui.trace({ status: reply?.status ?? 'error', ms: Math.round(now() - t0), note: `tool ${fc.name}` });
    if (cancelled.delete(fc.id)) return; // Live no longer wants this answer
    send(toolResponse(fc, reply));
  }

  const handlers = {
    audio: (b64, mime) => deps.player.play(b64, mime),
    interrupted: () => deps.player.clear(),
    heard: (t) => ui.heard((heard += t).trim()),
    said: (t) => ui.said((said += t).trim()),
    turnComplete: () => { heard = ''; said = ''; },
    toolCall: (fc) => runTool(fc),
    cancel: (ids) => ids.forEach((id) => cancelled.add(id)),
    handle: (h) => { resumeHandle = h; },
    goAway: () => reconnect('goAway'),
  };

  // One socket. Resolves on setupComplete; rejects if it closes before that.
  async function connect({ resume = false, withSetup = true } = {}) {
    const res = await deps.fetch('/api/live-token', { method: 'POST' });
    if (!res.ok) throw new Error(`live token: HTTP ${res.status}`);
    const { token, wsUrl, model } = await res.json();
    const t0 = now();
    return new Promise((resolve, reject) => {
      const sock = new deps.WebSocket(`${wsUrl}?access_token=${encodeURIComponent(token)}`);
      let ready = false;
      const fail = (err) => {
        clearTimeout(limit);
        sock.onclose = sock.onmessage = null;
        sock.close();
        reject(err);
      };
      const limit = setTimeout(() => fail(new Error(`no setupComplete within ${connectMs / 1000} s`)), connectMs);
      sock.onopen = () => {
        if (withSetup) sock.send(JSON.stringify({ setup: { model: `models/${model}`, ...(resume && resumeHandle ? { sessionResumption: { handle: resumeHandle } } : {}) } }));
      };
      sock.onmessage = async (e) => {
        let msg;
        try {
          msg = JSON.parse(await asText(e.data));
        } catch {
          return;
        }
        if (msg.setupComplete && !ready) {
          ready = true;
          clearTimeout(limit);
          ws = sock;
          ui.trace({ status: 'ok', ms: Math.round(now() - t0), note: `${resume ? 'reconnected' : 'connected'} ${model}` });
          resolve();
        }
        route(msg, handlers);
      };
      sock.onclose = (e) => {
        if (!ready) return fail(new Error(`closed before setup: ${e.code} ${e.reason ?? ''}`.trim()));
        if (sock === ws) reconnect(`closed ${e.code}`);
      };
    });
  }

  async function reconnect(why) {
    if (!on || reconnecting) return;
    reconnecting = true;
    const old = ws;
    ws = null;
    if (old) {
      old.onclose = null;
      old.close();
    }
    ui.trace({ status: 'retry', note: `reconnect: ${why}` });
    for (let i = 0; i < 2 && on; i++) {
      try {
        await connect({ resume: true });
        reconnecting = false;
        return;
      } catch (e) {
        ui.trace({ status: 'error', note: e.message });
      }
    }
    reconnecting = false;
    if (on) {
      stop();
      ui.stopped();
    }
  }

  async function start() {
    on = true;
    try {
      try {
        await connect();
      } catch (e) {
        // The docs say setup must come first, but the token already locks it: try once without sending it.
        ui.trace({ status: 'retry', note: `setup refused (${e.message}); trying without a setup message` });
        await connect({ withSetup: false });
      }
      stopMic = await deps.openMic((data) => send({ realtimeInput: { audio: { data, mimeType: 'audio/pcm;rate=16000' } } }));
      timer = setInterval(() => {
        const data = deps.frame();
        if (data) send({ realtimeInput: { video: { data, mimeType: 'image/jpeg' } } });
      }, 1000);
      ui.state(true);
    } catch (e) {
      ui.trace({ status: 'error', note: `live did not start: ${e.message}` });
      stop();
      throw e;
    }
  }

  function stop() {
    on = false;
    clearInterval(timer);
    stopMic?.();
    stopMic = null;
    deps.player.clear();
    if (ws) {
      ws.onclose = null;
      ws.close();
      ws = null;
    }
    ui.state(false);
  }

  return { start, stop, get on() { return on; }, handlers, runTool };
}
