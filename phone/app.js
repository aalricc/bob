import { S } from './strings.js';
import { createLive, createPlayer, openMic } from './live/live.js';

const MAX_SIDE = 1024;
const MAX_IMAGE = 390000; // /api/bob refuses an image over 400,000 base64 characters
const SETTLE_MS = 800;
const HEADING = { ready: S.whatNeed, done: S.finished, stopped: S.idle, need_photo: S.retakeHeading };
const YELLOW = '#fdd663'; // Google yellow
const INK = '#f28b82'; // Google red
const DARK = '#131314';

// --- pure helpers (exported for tests and the live harness) ---

/** Map an /api/bob reply onto the view that render() and renderJudge() read. */
export function toView(r) {
  const text = r.instruction_text || '';
  const says = r.message || (r.status === 'done' ? S.defaultDone : '');
  const message = r.status === 'step' ? text : (says || text);
  return {
    message,
    says, // the "BoB says" card: plain text from the server (try once more, done, need_photo, stopped)
    step: { n: r.step_number || 0 },
    arrow: { box: r.status === 'step' ? (r.target_box || []) : [], label: text, direction: r.arrow_direction || 'none' },
    status: r.status,
    canDone: r.status === 'step',
    canAsk: true,
    judge: { calls: r.trace || [] },
    speak: r.status === 'step' ? [r.message, text].filter(Boolean).join(' ') : message,
    badge: r.source_badge || '',
    diagram: r.diagram || '', // BoB's picture of the device, once drawn; it stays on screen for the whole guide
    marks: r.status === 'step' ? (r.marks || []) : [],
  };
}

/**
 * On BoB's picture of the device: a yellow ring round each button to press, numbered 1, 2, 3… when there is more than
 * one (the press order). marks = [[ymin,xmin,ymax,xmax], ...] in 0–1000 of the picture. Draws on top of what is there.
 */
export function drawMarks(ctx, marks, w, h, scale = 1) { // scale = on-screen px per picture px, so lines stay readable when the picture is shrunk
  const lw = Math.max(4, Math.min(w, h) / 120, 4 / scale);
  const r = Math.max(14, Math.min(w, h) / 32, 14 / scale); // number badge radius
  const edge = 2.5 / scale; // dark casing: yellow alone is 1.6:1 on white
  ctx.save();
  ctx.lineWidth = lw;
  ctx.strokeStyle = YELLOW;
  marks.forEach(([y0, x0, y1, x1], i) => {
    const [top, left, bottom, right] = [(y0 / 1000) * h, (x0 / 1000) * w, (y1 / 1000) * h, (x1 / 1000) * w];
    const pad = lw * 1.5;
    ctx.beginPath();
    ctx.ellipse((left + right) / 2, (top + bottom) / 2, (right - left) / 2 + pad, (bottom - top) / 2 + pad, 0, 0, Math.PI * 2);
    ctx.lineWidth = lw + 2 * edge;
    ctx.strokeStyle = DARK;
    ctx.stroke();
    ctx.lineWidth = lw;
    ctx.strokeStyle = YELLOW;
    ctx.stroke(); // the same path, twice: casing then yellow
    if (marks.length < 2) return;
    const bx = Math.max(r, left - r * 0.4), by = Math.max(r, top - r * 0.4);
    ctx.fillStyle = YELLOW;
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = edge;
    ctx.strokeStyle = DARK;
    ctx.stroke();
    ctx.fillStyle = '#131314';
    ctx.font = `800 ${Math.round(r * 1.3)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), bx, by + 1);
  });
  ctx.restore();
}

/**
 * A yellow ellipse around the box and a thick yellow arrow pointing at it. box = [ymin,xmin,ymax,xmax] in 0–1000 of the photo.
 * The arrow comes from above for `top*`, from below for `bottom*` (if it fits there), else from the side with more room.
 * Returns 'top' | 'bottom' (where the arrow came from), or null when nothing was drawn.
 */
export function drawArrow(ctx, box, direction, w, h) {
  ctx.clearRect(0, 0, w, h);
  if (!Array.isArray(box) || box.length !== 4) return null;
  const [y0, x0, y1, x1] = box.map((v, i) => (v / 1000) * (i % 2 ? w : h));
  const pad = Math.max(8, Math.min(w, h) / 50);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const rx = (x1 - x0) / 2 + pad, ry = (y1 - y0) / 2 + pad;
  const dir = String(direction || '');
  const lw = Math.max(5, Math.min(w, h) / 70);
  const len = Math.max(60, h / 7);
  const above = cy - ry, below = h - (cy + ry);
  const asked = dir.startsWith('top') ? true : dir.startsWith('bottom') ? false : null;
  // The model's side wins unless the arrow would not fit there (a box at the photo's edge).
  const fromTop = asked === null || (asked ? above : below) < len * 0.6 ? above >= below : asked;
  const s = fromTop ? -1 : 1;
  const tipY = cy + s * (ry + lw);
  const tailY = fromTop ? Math.max(lw, tipY - len) : Math.min(h - lw, tipY + len);
  const head = lw * 2.6;

  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  const arrow = (lineW, color) => {
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = lineW * 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, tailY);
    ctx.lineTo(cx, tipY + s * head);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, tipY);
    ctx.lineTo(cx - head * 1.3, tipY + s * head * 1.5);
    ctx.lineTo(cx + head * 1.3, tipY + s * head * 1.5);
    ctx.closePath();
    ctx.fill();
  };
  arrow(lw + 6, DARK); // dark casing first: yellow alone vanishes on a pale calculator or glare
  arrow(lw, YELLOW);
  ctx.restore();
  return fromTop ? 'top' : 'bottom';
}

/**
 * The first encoding that fits: quality 0.85 → 0.7 → 0.55 → 0.4 at `maxSide`, then the same at 800px.
 * encode(side, quality) → base64. Returns the smallest tried if none fits (the server then says so).
 */
export function fitJpeg(encode, maxSide = MAX_SIDE, limit = MAX_IMAGE) {
  let best = '';
  for (const side of maxSide > 800 ? [maxSide, 800] : [maxSide]) {
    for (const q of [0.85, 0.7, 0.55, 0.4]) {
      const b64 = encode(side, q);
      if (b64.length <= limit) return b64;
      if (!best || b64.length < best.length) best = b64;
    }
  }
  return best;
}

/** Current video frame (plus any `marks` canvas drawn on top) as base64 JPEG, no data: prefix, long side ≤ maxSide, under MAX_IMAGE. '' when no frame yet. */
export function grabFrame(video, marks, maxSide = MAX_SIDE) {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return '';
  return fitJpeg((side, quality) => {
    const k = Math.min(1, side / Math.max(vw, vh));
    const c = document.createElement('canvas');
    c.width = Math.round(vw * k);
    c.height = Math.round(vh * k);
    const ctx = c.getContext('2d');
    ctx.drawImage(video, 0, 0, c.width, c.height);
    if (marks?.width) ctx.drawImage(marks, 0, 0, c.width, c.height); // the user's red circle is part of the photo
    return c.toDataURL('image/jpeg', quality).split(',')[1];
  }, maxSide);
}

// Live sends at most this much of what the person said; /api/bob takes user_text up to 300.
export const clip = (text, max = 280) => String(text ?? '').trim().slice(0, max);

// --- app ---

// Boot only on the BoB page itself, so node tests and the live harness can import the helpers.
if (typeof document !== 'undefined' && document.getElementById('cam')) boot();

function boot() {
  const $ = (id) => document.getElementById(id);
  const video = $('cam'), still = $('still'), overlay = $('overlay'), ink = $('ink'), card = $('cam-card');
  const input = $('ask-input'), send = $('ask-send'), mic = $('mic'), pen = $('pen'), cancelPen = $('cancel-pen');
  const doneStep = $('done-step'), notSure = $('not-sure'), broken = $('quick-broken');
  const instruction = $('instruction'), stepN = $('step-n'), badge = $('badge'), label = $('answer-label');
  const soundToggle = $('sound-toggle'), judgeToggle = $('judge-toggle'), flip = $('flip-camera'), shutter = $('shutter'), retake = $('retake'), actions = $('actions');
  const player = new Audio();
  const picture = new Image();
  let sessionId = '';
  let busy = false;
  let soundOn = true;
  let inking = false;
  let multiCam = false;
  let asked = '';
  let helping = false; // after "I'm not sure": the next words are the problem, sent as action help
  let lastCalls = [];
  const liveRows = []; // judge rows from Live events; they stay across replies
  let talk = null; // the Gemini Live session while Speak is on
  let talkPlayer = null;

  const text = { 'start-title': S.startTitle, 'start-line1': S.startLine1, 'start-line2': S.startLine2, start: S.start, 'what-label': S.whatToDo,
    'says-label': S.bobSays, 'turn-label': S.yourTurn, 'quick-broken': S.broken, 'done-step': S.doneStep, 'not-sure': S.notSure,
    mic: S.mic, 'ask-send': S.send, 'judge-title': S.judge, 'looking-text': S.lookingChip, 'judge-toggle': S.judge,
    'pen-text': S.penShort, 'retake-text': S.retakeShort, 'flip-text': S.flipShort, 'cancel-text': S.cancelShort };
  for (const [id, t] of Object.entries(text)) $(id).textContent = t;
  input.placeholder = S.askPlaceholder;
  input.setAttribute('aria-label', S.askLabel);
  pen.setAttribute('aria-label', S.pen);
  shutter.setAttribute('aria-label', S.takePhoto);
  retake.setAttribute('aria-label', S.retake);
  flip.setAttribute('aria-label', S.flipShort);
  cancelPen.setAttribute('aria-label', S.cancelPen);
  $('judge-head').replaceChildren(...[S.colStage, S.colRoute, S.colModel, S.colStatus, S.colMs, S.colNote]
    .map((t) => Object.assign(document.createElement('th'), { textContent: t })));
  instruction.textContent = S.idle;
  renderJudge({ judge: { calls: [] } });
  setSound(true);

  // --- header toggles ---
  function setSound(on) {
    soundOn = on;
    soundToggle.setAttribute('aria-label', on ? S.soundOn : S.soundOff);
    soundToggle.title = on ? S.soundOn : S.soundOff;
    soundToggle.setAttribute('aria-pressed', String(on));
    talkPlayer?.mute(!on); // Live keeps listening; only its voice is muted
    if (!on) {
      player.pause();
      if ('speechSynthesis' in window) speechSynthesis.cancel();
    }
  }
  soundToggle.addEventListener('click', () => setSound(!soundOn));
  judgeToggle.addEventListener('click', () => {
    const show = $('judge').hidden;
    $('judge').hidden = !show;
    judgeToggle.setAttribute('aria-pressed', String(show));
  });

  // --- start: the camera turns on only when the user taps Start ---
  $('start').addEventListener('click', () => {
    $('start-screen').hidden = true;
    $('run-screen').hidden = false;
    $('start-line2').textContent = S.startLine2;
    openCamera({ facingMode: { ideal: 'environment' } }).catch(() => {
      $('run-screen').hidden = true;
      $('start-screen').hidden = false;
      $('start-line2').textContent = S.noCamera; // Start is the retry
    });
  });
  // Open a camera, stop the old one, and mirror it when it is a selfie camera. The flip button shows only with 2+ cameras.
  async function openCamera(video_) {
    const stream = await navigator.mediaDevices.getUserMedia({ video: video_, audio: false });
    video.srcObject?.getTracks().forEach((t) => t.stop());
    video.srcObject = stream;
    card.classList.toggle('mirror', stream.getVideoTracks()[0].getSettings().facingMode === 'user');
    multiCam = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput').length > 1;
    flip.hidden = !multiCam || inking;
  }
  flip.addEventListener('click', async () => {
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    const now = video.srcObject?.getVideoTracks()[0].getSettings().deviceId;
    const next = cams[(cams.findIndex((c) => c.deviceId === now) + 1) % cams.length];
    await openCamera({ deviceId: { exact: next.deviceId } }).catch(() => { instruction.textContent = S.flipFailed; });
    live();
  });
  // Card shape follows the camera (between 3:4 and 16:10), so the whole photo shows and the overlay lines up.
  video.addEventListener('loadedmetadata', () => {
    const r = Math.min(16 / 10, Math.max(3 / 4, video.videoWidth / video.videoHeight));
    card.style.aspectRatio = String(r);
    shutter.disabled = busy;
  });

  // --- pen: draw a red circle on the frozen photo; it is burned into the JPEG ---
  function setInking(on) {
    inking = on;
    card.classList.toggle('inking', on);
    cancelPen.hidden = !on;
    pen.hidden = on;
    flip.hidden = on || !multiCam;
    if (on) {
      video.pause();
      ink.width = video.videoWidth || ink.clientWidth;
      ink.height = video.videoHeight || ink.clientHeight;
      clearOverlay();
      label.hidden = true;
    }
  }
  pen.addEventListener('click', () => setInking(true));
  cancelPen.addEventListener('click', () => { setInking(false); clearInk(); if (still.hidden) live(); }); // a taken photo stays
  // Camera button: freeze the view to a photo, then circle it or ask; Retake goes back to the live camera.
  shutter.addEventListener('click', () => {
    video.pause();
    freeze();
    instruction.textContent = S.photoTaken;
  });
  retake.addEventListener('click', () => {
    live();
    instruction.textContent = S.idle;
  });
  setPhase();

  // Pointer position → photo pixels, through the same object-fit: contain the canvas uses.
  function toPhoto(e) {
    const r = ink.getBoundingClientRect();
    const k = Math.min(r.width / ink.width, r.height / ink.height);
    const x = (e.clientX - r.left - (r.width - ink.width * k) / 2) / k;
    return [card.classList.contains('mirror') ? ink.width - x : x, (e.clientY - r.top - (r.height - ink.height * k) / 2) / k];
  }
  ink.addEventListener('pointerdown', (e) => {
    if (!inking) return;
    ink.setPointerCapture(e.pointerId);
    const ctx = ink.getContext('2d');
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(4, ink.width / 120);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(...toPhoto(e));
  });
  ink.addEventListener('pointermove', (e) => {
    if (!inking || !ink.hasPointerCapture(e.pointerId)) return;
    const ctx = ink.getContext('2d');
    ctx.lineTo(...toPhoto(e));
    ctx.stroke();
  });

  const clearInk = () => ink.getContext('2d').clearRect(0, 0, ink.width, ink.height);
  const clearOverlay = () => overlay.getContext('2d').clearRect(0, 0, overlay.width, overlay.height);
  // The photo that was sent stays on screen under the arrow, even while Live keeps the camera running underneath.
  function freeze() {
    still.width = video.videoWidth;
    still.height = video.videoHeight;
    if (still.width) still.getContext('2d').drawImage(video, 0, 0);
    still.hidden = false;
    setPhase();
  }
  // Camera phase until a photo is taken; then photo phase (retake / circle / ask) until the camera goes live again.
  function setPhase() {
    $('run-screen').dataset.phase = still.hidden ? 'camera' : 'photo';
  }
  function live() {
    clearOverlay();
    clearInk();
    label.hidden = true;
    still.hidden = true;
    setPhase();
    return video.play().catch(() => {});
  }

  // --- render ---
  function setBusy(on) {
    busy = on;
    card.classList.toggle('busy', on);
    $('looking').hidden = !on;
    for (const b of [send, mic, doneStep, notSure, broken, pen, flip, shutter, retake]) b.disabled = on;
    shutter.disabled = on || !video.videoWidth; // no stream, no shutter
    if (on) {
      instruction.textContent = S.looking;
      stepN.hidden = true;
    }
  }

  function showSays(says) {
    $('says').hidden = !says && !asked; // your own last message stays visible even when BoB adds no text
    $('says-text').textContent = says;
    $('asked').hidden = !asked;
    $('asked-text').textContent = `${S.youAsked} ${asked}`;
    setAskedOpen(false);
    const t = $('asked-text'); // show the chevron only when the line is cut off
    requestAnimationFrame(() => $('asked').classList.toggle('truncated', t.scrollWidth > t.clientWidth));
  }
  function setAskedOpen(open) {
    $('asked').classList.toggle('open', open);
    $('asked').setAttribute('aria-expanded', String(open));
  }
  $('asked').addEventListener('click', () => setAskedOpen(!$('asked').classList.contains('open')));
  $('asked').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    setAskedOpen(!$('asked').classList.contains('open'));
  });

  function render(view) {
    const step = view.status === 'step';
    instruction.textContent = step ? view.arrow.label : HEADING[view.status] ?? S.retakeHeading;
    actions.hidden = !view.canDone;
    $('ask-send').className = view.canDone ? 'btn btn-dark' : 'btn btn-light'; // Done is the main action while a step is showing
    stepN.hidden = !step;
    stepN.textContent = `${S.stepN} ${view.step.n}`;
    badge.textContent = view.badge;
    showSays(view.says);
    broken.hidden = step;
    doneStep.hidden = notSure.hidden = !view.canDone;
    label.hidden = !(step && view.arrow.box.length);
    label.textContent = view.arrow.label;
    overlay.width = video.videoWidth || overlay.clientWidth;
    overlay.height = video.videoHeight || overlay.clientHeight;
    drawArrow(overlay.getContext('2d'), view.arrow.box, view.arrow.direction, overlay.width, overlay.height);
    showDiagram(view.diagram, view.marks);
    if (view.speak && !talk?.on) speak(view.speak); // during a Live chat, Live says it in the person's language
    if (view.status === 'ready') input.focus(); // BoB just asked "what do you need help with?"
  }

  // BoB's picture of the device under the instruction, with this step's buttons circled. Hidden until it is drawn.
  async function showDiagram(url, marks) {
    const box = $('diagram'), c = $('diagram-canvas');
    const hide = () => { box.hidden = true; $('run-screen').classList.remove('has-diagram'); };
    hide(); // never show the last step's picture under this step's instruction
    if (!url || !marks?.length) return; // an unmarked picture only pushes the Ask box off screen
    try {
      if (picture.dataset.url !== url) {
        picture.src = url;
        await picture.decode();
        picture.dataset.url = url;
      }
      c.width = picture.naturalWidth;
      c.height = picture.naturalHeight;
      const ctx = c.getContext('2d');
      ctx.drawImage(picture, 0, 0);
      box.hidden = false;
      $('run-screen').classList.add('has-diagram');
      drawMarks(ctx, marks, c.width, c.height, c.clientWidth / c.width || 1);
      c.setAttribute('aria-label', S.diagramAlt);
      box.scrollIntoView({ block: 'nearest' });
    } catch {
      hide(); // no picture: the arrow on the photo still shows the step
    }
  }

  function renderJudge(view) {
    lastCalls = view.judge.calls;
    const rows = [...lastCalls, ...liveRows].map((c) => {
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

  // Always BoB's one Gemini voice: a failed call is tried once more, then the text just stays on screen. The browser
  // voice is used only when the server has no voice at all (404), so the voice never switches mid-session.
  async function speak(text) {
    if (!soundOn) return;
    player.pause();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    for (let tries = 0; tries < 2; tries++) {
      try {
        const res = await fetch('/api/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
        if (res.status === 404) {
          if (soundOn && 'speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(text));
          return;
        }
        if (!res.ok) throw new Error(res.status);
        URL.revokeObjectURL(player.src);
        player.src = URL.createObjectURL(await res.blob());
        if (soundOn) await player.play().catch(() => {}); // a blocked autoplay is not a reason to call TTS again
        return;
      } catch {}
    }
  }

  // --- the one request ---
  // Returns the /api/bob reply, so Live's tools can answer with it. keepCamera: Live keeps the camera running.
  async function call(action, userText, { keepCamera = false } = {}) {
    if (busy) return { status: 'busy', message: 'Still working on the last request.' };
    if (action === 'ask' || action === 'help') asked = userText || '';
    if (action !== 'help') helping = false;
    setBusy(true);
    try {
      if (action === 'check_in' || action === 'done') {
        instruction.textContent = S.holdSteady;
        await live();
        await new Promise((r) => setTimeout(r, SETTLE_MS));
      }
      const image = grabFrame(video, inking ? ink : null);
      freeze();
      video.pause();
      if (inking) setInking(false); // the circle stays on screen until the camera goes live again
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
      setBusy(false);
      const view = toView(reply);
      render(view);
      renderJudge(view);
      if (reply.status === 'done' || reply.status === 'stopped') sessionId = '';
      // ready ("what do you need help with?") keeps the photo, so the Ask box stays on screen for the answer.
      if (reply.status !== 'step' && reply.status !== 'ready') live();
      else if (keepCamera) video.play().catch(() => {}); // the arrow stays on until the next reply
      return reply;
    } catch {
      setBusy(false);
      instruction.textContent = S.errorHeading;
      actions.hidden = true; // the old step's Done is the wrong action now
      clearOverlay();
      showSays(S.error);
      if (userText) input.value = userText; // keep what they typed; the photo stays, so Ask is the retry
      if (keepCamera) video.play().catch(() => {});
      return { status: 'error', message: S.error };
    }
  }

  $('ask').addEventListener('submit', (e) => {
    e.preventDefault();
    const t = input.value.trim();
    input.value = '';
    // After "I'm not sure", what they type or say is the problem, not a new question.
    if (helping && t) {
      helping = false;
      return void call('help', t);
    }
    call('ask', t);
  });
  broken.addEventListener('click', () => call('ask', S.broken));
  doneStep.addEventListener('click', () => call('done'));
  // "I'm not sure": BoB listens for what is wrong (Live if it is on or can start, else the text box and mic).
  notSure.addEventListener('click', () => {
    helping = true;
    showSays(S.tellMe);
    input.focus();
    if (!talk?.on) mic.click();
  });

  // Mic: record → POST /api/listen → {text} → ask. Web Speech recognition if that fails.
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recorder = null;

  function browserListen() {
    if (!Rec) return void showSays(S.error);
    const rec = new Rec();
    rec.lang = navigator.language || 'en-US';
    rec.interimResults = false;
    rec.onresult = (e) => {
      input.value = e.results[0][0].transcript.trim();
      if (!input.value) return void showSays(S.sayAgain); // they spoke: never treat silence as an empty Ask
      $('ask').requestSubmit(); // the submit handler decides: a new question, or what is wrong after "I'm not sure"
    };
    rec.onend = () => { mic.textContent = S.mic; };
    rec.onerror = (e) => showSays(e.error === 'not-allowed' ? S.micBlocked : S.noSpeech);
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
      showSays(S.sayAgain);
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

  // Speak: a Gemini Live conversation first; the record → /api/listen path if Live cannot start.
  const canTalk = 'AudioWorkletNode' in window && 'WebSocket' in window;
  const liveRow = (row) => {
    liveRows.push({ stage: 'live', route: 'live', model: 'Gemini Live', level: '', ms: '', ...row });
    renderJudge({ judge: { calls: lastCalls } });
  };
  function makeTalk() {
    talkPlayer = createPlayer();
    talkPlayer.mute(!soundOn);
    return createLive({
      fetch: (...a) => fetch(...a),
      WebSocket,
      openMic,
      player: talkPlayer,
      frame: () => (video.paused ? '' : grabFrame(video, null, 640)), // from the live video, not the frozen photo on screen
      tools: {
        next_step: ({ question }) => call('ask', clip(question), { keepCamera: true }),
        done: () => call('done', '', { keepCamera: true }),
        check_in: () => call('check_in', '', { keepCamera: true }),
        didnt_work: ({ what_happened }) => call('help', clip(what_happened ?? ''), { keepCamera: true }),
      },
      ui: {
        heard: (t) => { asked = t; showSays($('says-text').textContent); },
        said: (t) => showSays(t),
        state: (on) => { mic.textContent = on ? S.stopTalking : S.mic; },
        trace: liveRow,
        stopped: () => showSays(S.liveStopped),
      },
    });
  }

  if (canTalk || window.MediaRecorder || Rec) {
    mic.addEventListener('click', async () => {
      if (talk?.on) return talk.stop();
      if (recorder) return recorder.stop();
      if (canTalk) {
        try {
          mic.textContent = S.connecting;
          talk = makeTalk();
          await talk.start();
          video.play().catch(() => {}); // Live watches the camera; the taken photo stays on screen until the next reply
          return;
        } catch {
          talkPlayer?.close();
          talkPlayer = null;
          mic.textContent = S.mic;
        }
      }
      window.MediaRecorder ? record() : browserListen();
    });
  } else mic.hidden = true;
}
