import { S } from './strings.js';

const MAX_SIDE = 1024;
const SETTLE_MS = 800;

// --- pure helpers (exported for tests) ---

/** Map an /api/bob reply onto the view that render() and renderJudge() read. */
export function toView(r) {
  const text = r.instruction_text || '';
  const message = r.status === 'step' ? text : (r.message || text || (r.status === 'done' ? S.defaultDone : ''));
  return {
    message,
    step: { n: r.step_number || 0 },
    arrow: { box: r.status === 'step' ? (r.target_box || []) : [], label: text, direction: r.arrow_direction || 'none' },
    status: r.status,
    canDone: r.status === 'step',
    canAsk: true,
    judge: { calls: r.trace || [] },
    speak: message,
    badge: r.source_badge || '',
  };
}

/**
 * Circle the box and point an arrow at it. box = [ymin,xmin,ymax,xmax] in 0–1000 of the photo.
 * The arrow comes from above for `top*`, from below for `bottom*`, else from the side with more room.
 * Returns 'top' | 'bottom' (where the arrow came from), or null when nothing was drawn.
 */
export function drawArrow(ctx, box, direction, w, h) {
  ctx.clearRect(0, 0, w, h);
  if (!Array.isArray(box) || box.length !== 4) return null;
  const [y0, x0, y1, x1] = box.map((v, i) => (v / 1000) * (i % 2 ? w : h));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const r = Math.max(x1 - x0, y1 - y0) / 2 + Math.max(10, w / 60);
  const dir = String(direction || '');
  const fromTop = dir.startsWith('top') ? true
    : dir.startsWith('bottom') ? false
    : cy - r >= h - (cy + r);
  const len = Math.max(60, h / 6);
  const lw = Math.max(4, w / 150);
  const tipY = fromTop ? cy - r : cy + r;
  const tailY = fromTop ? Math.max(lw, tipY - len) : Math.min(h - lw, tipY + len);
  const head = lw * 4, s = fromTop ? -1 : 1;

  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.strokeStyle = ctx.fillStyle = '#facc15';
  ctx.shadowColor = 'rgba(0,0,0,.6)';
  ctx.shadowBlur = lw * 2;

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx, tailY);
  ctx.lineTo(cx, tipY + s * head);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx, tipY);
  ctx.lineTo(cx - head, tipY + s * head * 1.4);
  ctx.lineTo(cx + head, tipY + s * head * 1.4);
  ctx.closePath();
  ctx.fill();
  return fromTop ? 'top' : 'bottom';
}

/** Current video frame as base64 JPEG (no data: prefix), long side ≤ 1024px. '' when no frame yet. */
export function grabFrame(video) {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return '';
  const k = Math.min(1, MAX_SIDE / Math.max(vw, vh));
  const c = document.createElement('canvas');
  c.width = Math.round(vw * k);
  c.height = Math.round(vh * k);
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}

// --- app ---

// Boot only on the BoB page itself, so node tests and the live harness can import the helpers.
if (typeof document !== 'undefined' && document.getElementById('cam')) boot();

function boot() {
  const $ = (id) => document.getElementById(id);
  const video = $('cam'), overlay = $('overlay'), input = $('ask-input'), send = $('ask-send');
  const mic = $('mic'), checkIn = $('check-in'), instruction = $('instruction'), badge = $('badge');
  const player = new Audio();
  let sessionId = '';
  let busy = false;

  input.placeholder = S.askPlaceholder;
  input.setAttribute('aria-label', S.askLabel);
  send.textContent = S.send;
  mic.textContent = S.mic;
  checkIn.textContent = S.checkIn;
  $('judge-title').textContent = S.judge;
  $('judge-head').replaceChildren(...[S.colStage, S.colRoute, S.colModel, S.colStatus, S.colMs, S.colNote]
    .map((t) => Object.assign(document.createElement('th'), { textContent: t })));
  instruction.textContent = S.hello;
  renderJudge({ judge: { calls: [] } });

  navigator.mediaDevices?.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
    .then((stream) => { video.srcObject = stream; })
    .catch(() => { instruction.textContent = S.noCamera; });

  function setBusy(on) {
    busy = on;
    for (const b of [send, mic, checkIn]) b.disabled = on;
    if (on) instruction.textContent = S.thinking;
  }

  function render(view) {
    instruction.textContent = view.message;
    badge.textContent = view.badge;
    checkIn.hidden = !view.canDone;
    overlay.width = video.videoWidth || overlay.clientWidth;
    overlay.height = video.videoHeight || overlay.clientHeight;
    drawArrow(overlay.getContext('2d'), view.arrow.box, view.arrow.direction, overlay.width, overlay.height);
    if (view.speak) speak(view.speak);
  }

  // Gemini voice first; the browser voice if the server has none or it fails.
  async function speak(text) {
    player.pause();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    try {
      const res = await fetch('/api/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
      if (!res.ok) throw new Error(res.status);
      URL.revokeObjectURL(player.src);
      player.src = URL.createObjectURL(await res.blob());
      await player.play();
    } catch {
      if ('speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(text));
    }
  }

  function renderJudge(view) {
    const rows = view.judge.calls.map((c) => {
      const tr = document.createElement('tr');
      for (const v of [c.stage, c.route, `${c.model || ''}/${c.level || ''}`, c.status, c.ms, c.note]) {
        tr.append(Object.assign(document.createElement('td'), { textContent: v ?? '' }));
      }
      return tr;
    });
    if (!rows.length) {
      rows.push(document.createElement('tr'));
      rows[0].append(Object.assign(document.createElement('td'), { textContent: S.judgeEmpty, colSpan: 6 }));
    }
    $('judge-rows').replaceChildren(...rows);
  }

  function live() {
    overlay.getContext('2d').clearRect(0, 0, overlay.width, overlay.height);
    return video.play().catch(() => {});
  }

  async function call(action, userText) {
    if (busy) return;
    setBusy(true);
    try {
      if (action === 'check_in') {
        await live();
        await new Promise((r) => setTimeout(r, SETTLE_MS));
      }
      const image = grabFrame(video);
      video.pause();
      const body = { action };
      if (image) body.image = image;
      if (userText) body.user_text = userText;
      if (sessionId) body.session_id = sessionId;
      const res = await fetch('/api/bob', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const reply = await res.json();
      if (!res.ok || !reply.status) throw new Error(reply.message || res.status);
      if (reply.session_id) sessionId = reply.session_id;
      const view = toView(reply);
      render(view);
      renderJudge(view);
      if (reply.status === 'done' || reply.status === 'stopped') sessionId = '';
      if (reply.status !== 'step') live();
    } catch {
      instruction.textContent = S.error;
      live();
    } finally {
      setBusy(false);
    }
  }

  $('ask').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    input.value = '';
    call('ask', text);
  });
  checkIn.addEventListener('click', () => call('check_in'));

  // Mic: record → POST /api/listen → {text} → ask. Web Speech recognition if that fails.
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recorder = null;

  function browserListen() {
    if (!Rec) return void (instruction.textContent = S.error);
    const rec = new Rec();
    rec.lang = navigator.language || 'en-US';
    rec.interimResults = false;
    rec.onresult = (e) => call('ask', e.results[0][0].transcript.trim());
    rec.onend = () => { mic.textContent = S.mic; };
    mic.textContent = S.listening;
    rec.start();
  }

  async function heard(blob) {
    mic.textContent = S.mic;
    try {
      const res = await fetch('/api/listen', { method: 'POST', headers: { 'Content-Type': blob.type || 'audio/webm' }, body: blob });
      const { text } = await res.json();
      if (!res.ok || !text?.trim()) throw new Error(res.status);
      input.value = text.trim();
      $('ask').requestSubmit();
    } catch {
      instruction.textContent = S.sayAgain;
      browserListen();
    }
  }

  async function record() {
    if (recorder) return recorder.stop(); // second tap stops
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return browserListen();
    }
    const chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const type = recorder.mimeType;
      recorder = null;
      clearTimeout(cap);
      heard(new Blob(chunks, { type }));
    };
    const cap = setTimeout(() => recorder?.stop(), 15000); // one question, not a monologue
    recorder.start();
    mic.textContent = S.recording;
  }

  if (window.MediaRecorder || Rec) {
    mic.hidden = false;
    mic.addEventListener('click', () => (window.MediaRecorder ? record() : browserListen()));
  }
}
