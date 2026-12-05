import { S } from './strings.js';

const MAX_SIDE = 1024;
const MAX_IMAGE = 390000; // /api/bob refuses an image over 400,000 base64 characters
const HEADING = { ready: S.whatNeed, done: S.defaultDone, stopped: S.idle, need_photo: S.retakeHeading };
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
    diagram: r.diagram || '', // BoB's picture of the device, once drawn: the face this step is on (it turns when the next step is on another face)
    face: r.view || 'front',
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


// --- app ---

// Boot only on the BoB page itself, so node tests and the live harness can import the helpers.
if (typeof document !== 'undefined' && document.getElementById('cam')) boot();

function boot() {
  const $ = (id) => document.getElementById(id);
  const video = $('cam'), still = $('still'), overlay = $('overlay'), ink = $('ink'), card = $('cam-card');
  const input = $('ask-input'), send = $('ask-send'), mic = $('mic'), pen = $('pen'), cancelPen = $('cancel-pen');
  const doneStep = $('done-step'), notSure = $('not-sure');
  const prevStep = $('prev-step'), startOver = $('start-over'), backStep = $('back-step');
  const instruction = $('instruction'), stepN = $('step-n'), dots = $('step-dots'), badge = $('badge'), label = $('answer-label');
  const soundToggle = $('sound-toggle'), judgeToggle = $('judge-toggle'), flip = $('flip-camera'), shutter = $('shutter'), retake = $('retake'), actions = $('actions');
  const player = new Audio();
  const picture = new Image();
  let sessionId = '';
  let busy = false;
  let soundOn = true;
  let inking = false;
  let multiCam = false;
  let asked = '';
  let helping = false; // after "I'm stuck": the next words are the problem, sent as action help
  // '' = the camera / photo phases (ask). 'ready' = "what do you need help with?" on BoB's picture.
  // 'guide' = the picture + the step + I'm done / I'm stuck + previous / next. 'stuck' = photo, then Speak / Ask.
  let mode = '';
  let steps = []; // every step view given so far; Previous / Next move through them with no model call
  let at = -1; // index of the step on screen
  let lastCalls = [];
  let hasPicture = false;
  let tick = 0; // the wait timer
  let sureTimer = 0; // Start over asks twice in a guide

  const text = { 'start-title': S.startTitle, 'start-line1': S.startLine1, 'start-line2': S.startLine2, start: S.start, 'what-label': S.whatToDo,
    'says-label': S.bobSays, 'turn-label': S.yourTurn, 'done-step': S.doneStep, 'not-sure': S.notSure,
    'prev-step': S.prevStep, 'start-over': S.startOver, 'back-step': S.backStep,
    mic: S.mic, 'ask-send': S.send, 'judge-title': S.judge, 'looking-text': S.lookingChip, 'judge-toggle': S.judge,
    'pen-text': S.penShort, 'retake-text': S.retakeShort, 'flip-text': S.flipShort, 'cancel-text': S.cancelShort };
  for (const [id, t] of Object.entries(text)) $(id).textContent = t;
  input.placeholder = S.askPlaceholder;
  input.setAttribute('aria-label', S.askLabel);
  pen.setAttribute('aria-label', S.pen);
  shutter.setAttribute('aria-label', S.takePhoto);
  shutter.title = `${S.takePhoto} (${S.takeHint})`;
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
    soundToggle.setAttribute('aria-label', S.voice); // the pressed state says on / off
    soundToggle.title = on ? S.soundOn : S.soundOff;
    soundToggle.setAttribute('aria-pressed', String(on));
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
  let lastVideo = null; // the constraints in use, to reopen the same camera
  async function openCamera(video_) {
    lastVideo = video_;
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
    focusPrimary();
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
    if (mode === 'stuck') setStuckPrompt(S.tellMe); // the step stays on screen; now Speak / Ask
    else instruction.textContent = S.photoTaken;
  });
  retake.addEventListener('click', () => {
    live();
    if (mode === 'stuck') setStuckPrompt(S.stuckPhoto);
    else instruction.textContent = S.idle;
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
  // The photo that was sent stays on screen under the arrow.
  function freeze() {
    still.width = video.videoWidth;
    still.height = video.videoHeight;
    if (still.width) still.getContext('2d').drawImage(video, 0, 0);
    still.hidden = false;
    setPhase();
  }
  // Camera phase until a photo is taken; then photo phase (retake / circle / ask) until the camera goes live again.
  // During a guide the phase is 'guide' or 'stuck' instead.
  function setPhase() {
    const shot = still.hidden ? 'camera' : 'photo';
    $('run-screen').dataset.phase = mode === 'stuck' ? `stuck-${shot}` : mode || shot;
    if (mode === 'guide' || mode === 'ready' || mode === 'done') stopCamera(); // the picture is on screen, not the camera: the camera light goes off
    focusPrimary();
  }
  // The last frame stays on the paused video, so a photo already taken can still be sent after the camera stops.
  function stopCamera() {
    video.srcObject?.getTracks().forEach((t) => t.stop());
  }
  function cameraLive() {
    return video.srcObject?.getVideoTracks()[0]?.readyState === 'live';
  }
  // A page in the background must not keep the camera on; it comes back when the camera is needed again.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return stopCamera();
    if (/camera$/.test($('run-screen').dataset.phase) && !$('run-screen').hidden) live();
  });
  // Keyboard users: when the focused control disappears or is disabled, move focus to the phase's main control.
  function focusPrimary() {
    const a = document.activeElement;
    if (a && a !== document.body && !a.disabled && a.offsetParent) return;
    const p = $('run-screen').dataset.phase;
    const typing = matchMedia('(pointer: fine)').matches ? input : null; // a phone keyboard would cover the picture
    (p === 'guide' || p === 'done' ? doneStep : /^(ready|photo|stuck-photo)$/.test(p) ? typing : shutter)?.focus();
  }
  // Space or Enter takes the photo on a laptop.
  document.addEventListener('keydown', (e) => {
    if ((e.key !== ' ' && e.key !== 'Enter') || e.target.closest('input, button, [role=button]') || !/camera$/.test($('run-screen').dataset.phase)) return;
    e.preventDefault();
    if (!shutter.disabled) shutter.click();
  });
  function setMode(m) {
    mode = m;
    setPhase();
  }
  async function live() {
    clearOverlay();
    clearInk();
    label.hidden = true;
    still.hidden = true;
    setPhase();
    if (lastVideo && !cameraLive()) await openCamera(lastVideo).catch(() => { instruction.textContent = S.noCamera; });
    return video.play().catch(() => {});
  }

  // --- render ---
  function setBusy(on, action = '') {
    busy = on;
    card.classList.toggle('busy', on);
    $('looking').hidden = !on;
    for (const b of [send, mic, doneStep, notSure, pen, flip, shutter, retake, prevStep, startOver, backStep]) b.disabled = on;
    shutter.disabled = on || !video.videoWidth; // no stream, no shutter
    clearInterval(tick);
    if (!on) {
      setNav();
      focusPrimary();
      return;
    }
    const chip = mode || hasPicture ? S.lookingChip : S.drawingChip;
    // "I'm done" sends no photo, so BoB is not looking at anything: it is only getting the next step
    instruction.textContent = action === 'done' ? S.gettingNext : mode || hasPicture ? S.looking : S.drawing; // the first step waits for BoB's picture
    $('looking-text').textContent = chip;
    $('says').hidden = true; // the old answer is not shown while a new one is coming
    stepN.hidden = true;
    const t0 = Date.now();
    tick = setInterval(() => { // a long wait shows it is still working
      const secs = Math.round((Date.now() - t0) / 1000);
      if (secs >= 10) $('looking-text').textContent = `${chip} ${secs}s`;
    }, 1000);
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

  // One dot per step written so far (the total is not known up front): done, the one on screen, and any you went back past.
  function paintDots(show) {
    dots.hidden = !show || steps.length < 2;
    dots.replaceChildren(...steps.map((_, i) => Object.assign(document.createElement('i'), { className: i < at ? 'done' : i === at ? 'now' : '' })).slice(-12));
  }

  function render(view) {
    const step = view.status === 'step';
    const wrapUp = view.status === 'done' && mode === 'done'; // the last step is done: Finish is the one button
    instruction.textContent = step ? view.arrow.label : wrapUp ? view.says : HEADING[view.status] ?? S.retakeHeading;
    actions.hidden = !(view.canDone || wrapUp);
    doneStep.textContent = wrapUp ? S.finish : S.doneStep;
    stepN.hidden = !step;
    paintDots(step);
    stepN.textContent = `${S.stepN} ${view.step.n}${view.face && view.face !== 'front' ? ` · ${S.faces[view.face] ?? view.face}` : ''}${view.marks.length > 1 ? ` · ${S.pressRings} 1–${view.marks.length}` : ''}`;
    badge.textContent = view.badge;
    showSays(view.status === 'done' ? '' : view.says);
    doneStep.hidden = !(view.canDone || wrapUp);
    notSure.hidden = !view.canDone;
    label.hidden = !(step && view.arrow.box.length);
    label.textContent = view.arrow.label;
    overlay.width = video.videoWidth || overlay.clientWidth;
    overlay.height = video.videoHeight || overlay.clientHeight;
    drawArrow(overlay.getContext('2d'), view.arrow.box, view.arrow.direction, overlay.width, overlay.height);
    showDiagram(view.diagram, view.marks);
    if (view.speak) speak(view.speak); // said once; BoB then waits for a tap
    focusPrimary();
  }
  // "I'm stuck": the prompt is the heading, with the step it is about above it. No card: BoB has said nothing yet.
  function setStuckPrompt(text) {
    asked = '';
    instruction.textContent = text;
    stepN.hidden = !steps[at];
    paintDots(steps[at]);
    stepN.textContent = `${S.stepN} ${at + 1} · ${steps[at]?.arrow.label}`;
    showSays('');
  }

  // BoB's picture of the device on top during the guide, with this step's buttons circled. Hidden until it is drawn;
  // without it the guide shows the photo with the arrow instead.
  async function showDiagram(url, marks) {
    const box = $('diagram'), c = $('diagram-canvas');
    const has = (on) => { hasPicture = on; box.hidden = !on; $('run-screen').classList.toggle('has-picture', on); };
    if (!url) return void has(false);
    try {
      let turned = false;
      if (picture.dataset.url !== url) {
        turned = !!picture.dataset.url && !box.hidden; // another face of the device: the picture turns
        picture.src = url;
        await picture.decode();
        picture.dataset.url = url;
        delete picture.dataset.crop;
      }
      const [sx, sy, sw, sh] = JSON.parse(picture.dataset.crop ??= JSON.stringify(contentBox(picture)));
      c.width = sw;
      c.height = sh;
      const ctx = c.getContext('2d');
      ctx.drawImage(picture, sx, sy, sw, sh, 0, 0, sw, sh);
      has(true);
      if (turned) {
        box.classList.remove('turn');
        void box.offsetWidth; // restart the animation
        box.classList.add('turn');
      }
      // the boxes are 0–1000 of the whole picture: move them into the cropped one
      const inCrop = marks.map(([y0, x0, y1, x1]) => [y0, x0, y1, x1].map((v, i) => ((i % 2 ? (v / 1000) * picture.naturalWidth - sx : (v / 1000) * picture.naturalHeight - sy) / (i % 2 ? sw : sh)) * 1000));
      drawMarks(ctx, inCrop, c.width, c.height, Math.min(c.clientWidth / c.width, c.clientHeight / c.height) || 1); // sized in screen pixels once it is on screen
      c.setAttribute('aria-label', S.diagramAlt);
    } catch {
      has(false);
    }
  }

  // The drawing without its white margins, so a wide device (earbuds) is not a small thing in a tall frame: [x, y, w, h] in picture pixels.
  function contentBox(img) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const { data, width, height } = g.getImageData(0, 0, c.width, c.height);
    let [x0, y0, x1, y1] = [width, height, -1, -1];
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        const i = (y * width + x) * 4;
        if (Math.min(data[i], data[i + 1], data[i + 2]) < 225) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
      }
    }
    if (x1 < 0) return [0, 0, width, height];
    const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04);
    [x0, y0, x1, y1] = [Math.max(0, x0 - pad), Math.max(0, y0 - pad), Math.min(width, x1 + pad), Math.min(height, y1 + pad)];
    return [x0, y0, x1 - x0, y1 - y0];
  }

  function renderJudge(view) {
    lastCalls = view.judge.calls;
    const rows = lastCalls.map((c) => {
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
  const voiceLoads = new Map(); // text → promise of its audio URL ('' = the server has no voice, null = it failed)
  function loadVoice(text) {
    if (!voiceLoads.has(text)) {
      voiceLoads.set(text, (async () => {
        for (let tries = 0; tries < 2; tries++) {
          try {
            const res = await fetch('/api/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
            if (res.status === 404) return '';
            if (!res.ok) throw new Error(res.status);
            return URL.createObjectURL(await res.blob()); // shortcut: kept for the page's life; a guide is a few dozen short lines
          } catch {}
        }
        voiceLoads.delete(text); // a failure is not remembered: the next time asks again
        return null;
      })());
    }
    return voiceLoads.get(text);
  }
  // The words and the voice arrive together: the screen waits (still "Let me look") until the audio is ready, up to 8 s.
  async function speechReady(text) {
    if (soundOn && text) await Promise.race([loadVoice(text), new Promise((r) => setTimeout(r, 8000))]);
  }
  async function speak(text) {
    if (!soundOn) return;
    player.pause();
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    const url = await loadVoice(text);
    if (url) {
      player.src = url;
      if (soundOn) await player.play().catch(() => {}); // a blocked autoplay is not a reason to call TTS again
    } else if (url === '' && soundOn && 'speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  }

  // --- the one request ---
  async function call(action, userText) {
    if (busy) return;
    if (action === 'ask' || action === 'help') asked = userText || '';
    if (action === 'done') asked = ''; // your last message belongs to the step it was about
    if (action !== 'help') helping = false;
    setBusy(true, action);
    try {
      // "I'm done" sends no photo: they are looking at BoB's picture, not pointing the camera. BoB reuses the last one.
      const image = action === 'done' ? '' : grabFrame(video, inking ? ink : null);
      if (image) {
        freeze();
        video.pause();
      }
      if (inking) setInking(false); // the circle stays on screen until the camera goes live again
      const body = { action };
      if (action === 'help' && at >= 0) body.at_step = at + 1; // they may have gone back to an earlier step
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
      await speechReady(toView(reply).speak); // the words and the voice appear together
      setBusy(false);
      let view = toView(reply);
      if (reply.status === 'need_photo' && mode === 'stuck') { // still stuck: retake and tell BoB again
        renderJudge(view);
        return setStuckPrompt(view.says || S.retakeHeading);
      }
      const midGuide = steps[at] && (mode === 'guide' || mode === 'stuck');
      // Mid-guide, a failed model call (need_photo) keeps the step on screen with the message; the tap can be tried again.
      if (reply.status === 'need_photo' && midGuide) view = { ...steps[at], says: view.says, speak: view.says, judge: view.judge };
      else if (reply.status === 'step') {
        // Step n replaces step n and drops any after it (a fix after going back starts a new path from there).
        steps = steps.slice(0, reply.step_number - 1);
        at = steps.push(view) - 1;
      } else if (!(reply.status === 'done' && midGuide)) [steps, at] = [[], -1];
      if (reply.status === 'done' || reply.status === 'stopped') [sessionId, asked] = ['', ''];
      if (view.status === 'step') setMode('guide');
      else if (reply.status === 'done' && midGuide) setMode('done'); // the last step is done: BoB waits for Finish, it does not leave by itself
      else if (reply.status === 'ready') setMode('ready'); // "what do you need help with?" on BoB's picture + the Ask box
      else {
        setMode('');
        live();
      }
      render(view);
      renderJudge(view);
      setNav();
    } catch {
      setBusy(false);
      if (mode === 'stuck') { // stay here: the photo is on screen, so Ask is the retry
        setStuckPrompt(S.error);
        if (userText) input.value = userText;
        return;
      }
      if (steps[at] && mode) {
        setMode('guide');
        return render({ ...steps[at], says: S.error, speak: '' }); // the step stays: the buttons can be tapped again
      }
      showSays(S.error);
      instruction.textContent = S.errorHeading;
      if (userText) input.value = userText; // keep what they typed; the photo stays on screen, so Ask is the retry
    }
  }

  $('ask').addEventListener('submit', (e) => {
    e.preventDefault();
    const t = input.value.trim();
    input.value = '';
    if (recorder) {
      dropRecording = true; // they typed instead: the open recording is thrown away, not sent as a second answer
      recorder.stop();
    }
    // After "I'm stuck", what they type or say is the problem, not a new question.
    if (helping) return void (t ? call('help', t) : setStuckPrompt(S.tellMe));
    call('ask', t);
  });
  // Previous / Next: steps already given, no model call. I'm done on an earlier step just moves forward.
  function goTo(i) {
    at = i;
    asked = '';
    render(steps[at]);
    setNav();
  }
  function setNav() {
    prevStep.hidden = at <= 0;
  }
  prevStep.addEventListener('click', () => at > 0 && goTo(at - 1));
  // Start over: back to the camera. In a guide it takes a second tap, so a slip does not lose the steps.
  startOver.addEventListener('click', () => {
    if (mode === 'guide' && !sureTimer) {
      startOver.textContent = S.startOverSure;
      sureTimer = setTimeout(resetSure, 4000);
      return;
    }
    restart();
  });
  // Back to the camera for a new problem.
  function restart() {
    resetSure();
    [steps, at, sessionId, asked, helping] = [[], -1, '', '', false];
    setMode('');
    live();
    render({ status: 'stopped', arrow: { box: [], label: '', direction: 'none' }, says: '', step: { n: 0 }, badge: '', diagram: '', marks: [], canDone: false, speak: '' });
    setNav();
  }
  function resetSure() {
    clearTimeout(sureTimer);
    sureTimer = 0;
    startOver.textContent = S.startOver;
  }
  doneStep.addEventListener('click', () => (mode === 'done' ? restart() : at < steps.length - 1 ? goTo(at + 1) : call('done')));
  // "I'm stuck": a photo of where they are stuck first (camera + shutter), then retake / circle / Speak / Ask.
  notSure.addEventListener('click', () => {
    helping = true;
    setMode('stuck');
    live();
    setStuckPrompt(S.stuckPhoto);
  });
  backStep.addEventListener('click', () => {
    helping = false;
    if (recorder) {
      dropRecording = true; // back to the step: whatever was being recorded is not sent
      recorder.stop();
    }
    setMode('guide');
    render({ ...steps[at], speak: '' });
  });

  // Mic: record → POST /api/listen → {text} → ask. Web Speech recognition if that fails.
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recorder = null;
  let dropRecording = false;
  let listening = null; // { stop, cancel } while the mic is open

  // While the mic is open the bottom row is Cancel / Stop (square); otherwise Speak / Ask.
  function setListening(now) {
    listening = now;
    $('ask').classList.toggle('listening', !!now);
    mic.textContent = now ? S.stopSpeaking : S.mic;
    send.textContent = now ? S.cancel : S.send;
    input.placeholder = now ? S.listeningHint : S.askPlaceholder;
  }
  // Cancel throws the recording away; it is never sent.
  send.addEventListener('click', (e) => {
    if (!listening) return;
    e.preventDefault();
    listening.cancel();
  });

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
    rec.onend = () => setListening(null);
    rec.onerror = (e) => showSays(e.error === 'not-allowed' ? S.micBlocked : S.noSpeech);
    setListening({ stop: () => rec.stop(), cancel: () => rec.abort() });
    rec.start();
  }

  async function heard(blob) {
    try {
      const res = await fetch('/api/listen', { method: 'POST', headers: { 'Content-Type': blob.type || 'audio/webm' }, body: blob });
      const { text } = await res.json();
      if (!res.ok || !text?.trim()) throw new Error(res.status);
      input.value = text.trim();
      $('ask').requestSubmit();
    } catch {
      showSays(S.sayAgain); // BoB never starts listening on its own: they tap Speak again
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
      setListening(null);
      if (dropRecording) return void (dropRecording = false);
      heard(new Blob(chunks, { type }));
    };
    const cap = setTimeout(() => recorder?.stop(), 15000); // one question, not a monologue
    recorder.start();
    setListening({ stop: () => recorder?.stop(), cancel: () => { dropRecording = true; recorder?.stop(); } });
  }

  // Speak: BoB listens only after a tap, until Stop (or 15 s). Cancel drops it.
  if (window.MediaRecorder || Rec) {
    mic.addEventListener('click', () => {
      if (listening) return listening.stop();
      window.MediaRecorder ? record() : browserListen();
    });
  } else mic.hidden = true;
}
