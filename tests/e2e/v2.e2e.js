// E2E with the scripted provider: empty Ask → "This is ... what do you need?" → ask → circle + arrow → Done, next step →
// step 2 → I'm not sure + typed problem → rescue step → Done, next step → done.
// Writes screenshots + run.json to evidence/v2/scripted/. Exits 1 on any failure.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from '../../backend/server.js';
import { createScripted } from '../fixtures/scripted-provider.js';

const OUT = new URL('../../evidence/v2/scripted/', import.meta.url).pathname;
const GUIDE = Array.from({ length: 300 }, (_, i) => `${i + 1}. Line ${i + 1} of the guide.`).join('\n');
const step = (n, text, box) => ({ step_number: n, instruction_text: text, target_box: box, arrow_direction: 'top', source_badge: 'Official Manual', expected_result: 'The screen changes.' });

const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
// BoB's drawn picture of the device: a plain grey "calculator" JPEG made in the browser (the real one comes from Nano Banana).
const picture = await (await browser.newPage()).evaluate(() => {
  const c = Object.assign(document.createElement('canvas'), { width: 300, height: 400 });
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, 300, 400);
  x.fillStyle = '#555';
  x.fillRect(40, 20, 220, 360);
  return c.toDataURL('image/jpeg', 0.9).split(',')[1];
});
const KEYS = [{ id: 'second', label: '2nd', box: [500, 150, 540, 300] }, { id: 'graph', label: 'graph', box: [450, 700, 490, 850] }, { id: 'x_inverse', label: 'x⁻¹ / MATRIX', box: [600, 150, 640, 300] }];

const provider = createScripted({
  draw: picture,
  keys: { keys: KEYS },
  spot: { device_id: 'ti_84_plus_ce', make: 'Texas Instruments', model: 'TI-84 Plus CE', screen_state: 'home screen', identified: true },
  fetch: { found: true, source_url: 'https://education.ti.com/guidebook.pdf', guide_text: GUIDE },
  slice: [
    { code: 'print("\\n".join(GUIDE_TEXT.split("\\n")[10:40]))' },
    { code: '', step: { ...step(1, 'Press the blue 2nd button, top left.', [450, 300, 550, 420]), keys: ['second', 'x_inverse'] } },
    { code: '', step: { ...step(2, 'Now press the graph button, top right.', [250, 700, 330, 820]), keys: ['graph'] } },
    { code: '', step: { ...step(3, 'The graph is on the screen. You are done.', []), finished: true } },
    { code: '', step: step(1, 'Press the blue 2nd button, top left.', [450, 300, 550, 420]) }, // the Live section's step
  ],
  rescue: { code: '', step: step(2, 'Press graph once more, the far right key on the top row.', [250, 760, 330, 900]) },
});

const guidesDir = await mkdtemp(join(tmpdir(), 'bob-e2e-'));
const server = createServer({ provider, guidesDir });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const run = { started: new Date().toISOString(), provider: 'scripted', steps: [] };
let failed = false;

try {
  await mkdir(OUT, { recursive: true });
  const page = await (await browser.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 400, height: 860 } })).newPage();
  // "I'm not sure" starts listening: here Live is unavailable and the recorder is a no-op, so the test types instead.
  await page.route('**/api/live-token', (r) => r.fulfill({ status: 502, json: { error: 'no live in this test' } }));
  await page.addInitScript(() => {
    window.MediaRecorder = class { constructor() {} start() {} stop() {} };
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  run.requests = [];
  page.on('request', (req) => {
    if (req.url().endsWith('/api/bob')) run.requests.push({ ...JSON.parse(req.postData()), image: undefined });
  });
  page.on('response', async (res) => {
    if (res.url().endsWith('/api/bob')) run.steps.push(await res.json());
  });
  const instruction = page.getByTestId('instruction');
  const diagramYellow = () => page.getByTestId('diagram-canvas').evaluate((c) => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] > 150 && d[i + 2] < 90) n++;
    return n;
  });
  const overlayPixels = () => page.getByTestId('overlay').evaluate((c) => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
    return n;
  });

  await page.goto(base);
  await page.screenshot({ path: join(OUT, '00-start.png') });
  await page.getByTestId('start').click(); // the camera turns on only after Start
  await page.waitForFunction(() => document.getElementById('cam').videoWidth > 0);
  assert.ok(!(await page.getByTestId('quick-broken').isVisible()), 'the camera screen has no ask controls');
  await page.getByTestId('shutter').click(); // take the photo, then circle / ask
  assert.ok(await page.getByTestId('quick-broken').isVisible(), "idle shows Something's broken");

  // Ask with no words: BoB names the device and asks what they need. No step, no arrow.
  await page.getByTestId('ask-send').click();
  await page.waitForFunction(() => document.getElementById('says-text').textContent.includes('What do you need help with?'));
  assert.equal(run.steps.at(-1).status, 'ready');
  assert.match(await page.locator('#says-text').textContent(), /This is Texas Instruments TI-84 Plus CE/);
  assert.equal(await overlayPixels(), 0, 'no arrow before a question');
  assert.ok(await page.getByTestId('done').isHidden());
  await page.screenshot({ path: join(OUT, '00b-ready.png'), fullPage: true });

  // Pen: circle something on the frozen photo; the red circle is burned into the JPEG that is sent.
  await page.getByTestId('pen').click();
  const ink = await page.locator('#ink').boundingBox();
  const cx = ink.x + ink.width * 0.3, cy = ink.y + ink.height * 0.5, r = ink.height * 0.15;
  await page.mouse.move(cx + r, cy);
  await page.mouse.down();
  for (let a = 0; a <= 2 * Math.PI + 0.3; a += 0.3) await page.mouse.move(cx + r * Math.cos(a), cy + r * Math.sin(a));
  await page.mouse.up();
  run.inkPixels = await page.locator('#ink').evaluate((c) => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
    return n;
  });
  assert.ok(run.inkPixels > 200, `red circle drawn (${run.inkPixels} px)`);
  await page.screenshot({ path: join(OUT, '01-circle.png') });

  await page.getByTestId('ask-input').fill('How do I draw a graph?');
  await page.getByTestId('ask-send').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=instruction]').textContent.startsWith('Press the blue'));
  run.overlayPixelsStep1 = await overlayPixels();
  assert.ok(run.overlayPixelsStep1 > 500, `circle + arrow drawn (${run.overlayPixelsStep1} px)`);
  assert.equal(await page.getByTestId('badge').textContent(), 'Official Manual');
  assert.equal(await page.getByTestId('done').textContent(), 'Done, next step');
  assert.equal(await page.getByTestId('not-sure').textContent(), "I'm not sure");
  // BoB's picture of the device, with this step's two buttons ringed and numbered 1, 2.
  await page.getByTestId('diagram').waitFor({ state: 'visible' });
  run.diagramYellowStep1 = await diagramYellow();
  assert.ok(run.diagramYellowStep1 > 300, `buttons ringed on the device picture (${run.diagramYellowStep1} px)`);
  assert.equal(run.steps.at(-1).marks.length, 2, 'two presses → two numbered rings');
  await page.getByTestId('judge-toggle').click();
  assert.ok(await page.getByTestId('judge').isVisible(), 'judge view toggles on');
  await page.screenshot({ path: join(OUT, '02-step1.png'), fullPage: true });

  await page.getByTestId('done').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=instruction]').textContent.startsWith('Now press the graph'));
  run.overlayPixelsStep2 = await overlayPixels();
  assert.deepEqual(run.steps.at(-1).marks, [KEYS[1].box], 'step 2 rings graph only');
  assert.ok(await page.getByTestId('diagram').isVisible(), 'the picture stays for the whole guide');
  assert.ok(run.overlayPixelsStep2 > 500, 'step 2 arrow drawn');
  await page.screenshot({ path: join(OUT, '03-step2.png'), fullPage: true });

  // I'm not sure → BoB asks what is wrong → the typed answer goes to rescue as action help.
  await page.getByTestId('not-sure').click();
  await page.waitForFunction(() => document.getElementById('says-text').textContent.startsWith("Tell me what's wrong"));
  await page.getByTestId('ask-input').fill('I cannot find the graph key');
  await page.getByTestId('ask-send').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=instruction]').textContent.startsWith('Press graph once more'));
  assert.ok((await overlayPixels()) > 500, 'rescue step arrow drawn');
  await page.screenshot({ path: join(OUT, '03b-not-sure.png'), fullPage: true });

  await page.getByTestId('done').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=done]').hidden);
  for (let i = 0; i < 50 && run.steps.length < 5; i++) await page.waitForTimeout(20); // the response listener records it async
  assert.equal(run.steps.at(-1).status, 'done');
  assert.ok((await instruction.textContent()).length > 0, 'done message shown');
  await page.screenshot({ path: join(OUT, '04-done.png'), fullPage: true });

  assert.deepEqual(run.steps.map((s) => s.status), ['ready', 'step', 'step', 'step', 'done']);
  const modelRoutes = provider.routes().filter((r) => !['speak', 'draw', 'keys'].includes(r)); // speak = TTS; draw + keys run in the background
  assert.equal(provider.routes().filter((r) => r === 'draw').length, 1, 'the device is drawn once');
  assert.deepEqual(modelRoutes, ['spot', 'fetch', 'slice', 'slice', 'slice', 'rescue', 'slice'], 'no photo check (verify) on Done');
  const helpBody = JSON.parse(run.requests.find((b) => b.action === 'help') ? JSON.stringify(run.requests.find((b) => b.action === 'help')) : '{}');
  assert.equal(helpBody.user_text, 'I cannot find the graph key');
  assert.deepEqual(errors, [], 'no page errors');
  run.routes = provider.routes();

  // Gemini Live: a stubbed token + a fake socket in the page. Live asks for a step through the next_step tool;
  // the phone runs the normal ask flow (arrow drawn) and answers with a toolResponse.
  const talk = await (await browser.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 400, height: 860 } })).newPage();
  talk.on('pageerror', (e) => errors.push(e.message));
  await talk.route('**/api/live-token', (r) => r.fulfill({ json: { token: 'tok', wsUrl: 'wss://live.invalid/ws', model: 'gemini-4-live' } }));
  await talk.addInitScript(() => {
    window.__ws = [];
    window.WebSocket = class FakeLive {
      constructor(url) {
        this.url = url;
        this.sent = [];
        this.readyState = 0;
        window.__ws.push(this);
        setTimeout(() => { this.readyState = 1; this.onopen?.(); });
      }
      send(d) {
        const m = JSON.parse(d);
        this.sent.push(m);
        if (m.setup) setTimeout(() => this.emit({ setupComplete: {} }));
      }
      emit(msg) { this.onmessage?.({ data: JSON.stringify(msg) }); }
      close() { this.readyState = 3; }
    };
  });
  await talk.goto(base);
  await talk.getByTestId('start').click();
  await talk.waitForFunction(() => document.getElementById('cam').videoWidth > 0);
  await talk.getByTestId('shutter').click();
  await talk.locator('#mic').click();
  await talk.waitForFunction(() => document.getElementById('mic').textContent === 'Stop talking');
  const ws = await talk.evaluate(() => ({ url: window.__ws[0].url, first: window.__ws[0].sent[0] }));
  assert.equal(ws.url, 'wss://live.invalid/ws?access_token=tok');
  assert.deepEqual(ws.first, { setup: { model: 'models/gemini-4-live' } });
  await talk.waitForFunction(() => window.__ws[0].sent.some((m) => m.realtimeInput?.audio?.mimeType === 'audio/pcm;rate=16000'), null, { timeout: 10000 });
  await talk.waitForFunction(() => window.__ws[0].sent.some((m) => m.realtimeInput?.video?.mimeType === 'image/jpeg'), null, { timeout: 5000 });

  await talk.evaluate(() => {
    const ws = window.__ws[0];
    ws.emit({ serverContent: { inputTranscription: { text: 'how do I graph' } } });
    ws.emit({ toolCall: { functionCalls: [{ id: 'call-1', name: 'next_step', args: { question: 'how do I graph' } }] } });
  });
  await talk.waitForFunction(() => window.__ws[0].sent.some((m) => m.toolResponse));
  const answer = await talk.evaluate(() => window.__ws[0].sent.find((m) => m.toolResponse).toolResponse.functionResponses[0]);
  assert.equal(answer.id, 'call-1');
  assert.equal(answer.name, 'next_step');
  assert.equal(answer.response.status, 'step');
  assert.match(answer.response.instruction, /press/i);
  assert.equal(answer.response.scheduling, 'WHEN_IDLE');
  run.liveToolResponse = answer;
  run.overlayPixelsLive = await talk.getByTestId('overlay').evaluate((c) => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
    return n;
  });
  assert.ok(run.overlayPixelsLive > 500, 'Live step draws the arrow');
  assert.equal(await talk.evaluate(() => document.getElementById('cam').paused), false, 'camera stays live during a Live chat');
  await talk.getByTestId('judge-toggle').click();
  assert.match(await talk.getByTestId('judge').textContent(), /connected gemini-4-live[\s\S]*tool next_step/);
  await talk.screenshot({ path: join(OUT, '05-live-step.png'), fullPage: true });
  await talk.locator('#mic').click();
  await talk.waitForFunction(() => document.getElementById('mic').textContent === 'Speak');

  run.result = 'pass';
  console.log("e2e PASS: empty Ask → ready → ask → arrow → Done → step 2 → I'm not sure → rescue → Done → done; Live tool call → arrow + toolResponse");
} catch (e) {
  failed = true;
  run.result = 'fail';
  run.error = e.message;
  console.error('e2e FAIL:', e.stack);
} finally {
  run.finished = new Date().toISOString();
  await writeFile(join(OUT, 'run.json'), JSON.stringify(run, null, 2)).catch(() => {});
  await browser.close();
  server.close();
  await rm(guidesDir, { recursive: true, force: true });
  process.exitCode = failed ? 1 : 0;
}
