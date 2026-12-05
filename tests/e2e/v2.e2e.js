// E2E with the scripted provider: empty Ask → "what do you need?" → ask → BoB's picture with numbered rings → I'm done →
// step 2 → I'm stuck (camera + Ask back) → rescue step → I'm done → done.
// Writes screenshots + run.json to evidence/v2/scripted/. Exits 1 on any failure.
import { RLM } from '../../backend/config/models.js';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from '../../backend/server.js';
import { createScripted } from '../fixtures/scripted-provider.js';

RLM.inlineChars = 0; // the script answers the REPL loop one step at a time
RLM.ahead = 0;

const OUT = fileURLToPath(new URL('../../evidence/v2/scripted/', import.meta.url));
const GUIDE = Array.from({ length: 300 }, (_, i) => `${i + 1}. Line ${i + 1} of the guide.`).join('\n');
const step = (n, text, box) => ({ step_number: n, instruction_text: text, target_box: box, arrow_direction: 'top', source_badge: 'Official Manual', expected_result: 'The screen changes.', view: 'front' });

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
  spot: { device_id: 'ti_84_plus_ce', make: 'Texas Instruments', model: 'TI-84 Plus CE', screen_state: 'home screen', look: 'black body, blue 2nd key', identified: true },
  fetch: { found: true, source_url: 'https://education.ti.com/guidebook.pdf', guide_text: GUIDE },
  slice: [
    { code: 'print("\\n".join(GUIDE_TEXT.split("\\n")[10:40]))' },
    { code: '', step: { ...step(1, 'Press the blue 2nd button, top left.', [450, 300, 550, 420]), keys: ['second', 'x_inverse'] } },
    { code: '', step: { ...step(2, 'Now press the graph button, top right.', [250, 700, 330, 820]), keys: ['graph'] } },
    { code: '', step: { ...step(3, 'The graph is on the screen. You are done.', []), finished: true, keys: [] } },
  ],
  rescue: { code: '', step: { ...step(2, 'Press graph once more, the far right key on the top row.', [250, 760, 330, 900]), keys: ['graph'] } },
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
  // "I'm stuck" starts listening: here the recorder is a no-op, so the test types instead.
  await page.addInitScript(() => {
    window.MediaRecorder = class { constructor() {} start() {} stop() {} };
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  run.requests = [];
  page.on('request', (req) => {
    if (req.url().endsWith('/api/bob')) { const b = JSON.parse(req.postData()); run.requests.push({ ...b, image: undefined, hasImage: !!b.image }); }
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
  assert.ok(!(await page.getByTestId('ask-input').isVisible()), 'the camera screen has no ask controls');
  await page.getByTestId('shutter').click(); // take the photo, then circle / ask
  assert.ok(await page.getByTestId('ask-input').isVisible(), 'after the photo the Ask box shows');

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

  // Ask with no words: BoB names the device and asks what they need. No step, no arrow.
  await page.getByTestId('ask-send').click();
  await page.waitForFunction(() => document.getElementById('says-text').textContent.includes('What do you need help with?'));
  assert.equal(run.steps.at(-1).status, 'ready');
  assert.match(await page.locator('#says-text').textContent(), /This is Texas Instruments TI-84 Plus CE/);
  assert.equal(await overlayPixels(), 0, 'no arrow before a question');
  assert.ok(await page.getByTestId('done').isHidden());
  await page.getByTestId('diagram').waitFor({ state: 'visible' }); // "This is X" comes with BoB's picture of it
  assert.ok(await page.locator('#cam-card').isHidden(), 'ready: the picture, not the camera');
  assert.ok(await page.getByTestId('ask-input').isVisible(), 'ready: the Ask box waits for the question');
  await page.screenshot({ path: join(OUT, '00b-ready.png'), fullPage: true });

  await page.getByTestId('ask-input').fill('How do I draw a graph?');
  await page.getByTestId('ask-send').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=instruction]').textContent.startsWith('Press the blue'));
  run.overlayPixelsStep1 = await overlayPixels();
  assert.ok(run.overlayPixelsStep1 > 500, `circle + arrow drawn (${run.overlayPixelsStep1} px)`);
  assert.equal(await page.getByTestId('badge').textContent(), 'Official Manual');
  assert.equal(await page.getByTestId('done').textContent(), 'Next step');
  assert.equal(await page.getByTestId('not-sure').textContent(), "I'm stuck");
  // Guide: BoB's picture on top with this step's two buttons ringed and numbered 1, 2; no camera, no Ask box.
  await page.getByTestId('diagram').waitFor({ state: 'visible' });
  assert.ok(await page.locator('#cam-card').isHidden(), 'the picture replaces the camera during the guide');
  assert.ok(await page.getByTestId('ask-input').isHidden(), 'no Ask box during the guide: BoB waits for a button');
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
  // Previous and I'm done (on an earlier step) move through the steps already given, with no request.
  const asked = run.requests.length;
  await page.getByTestId('prev-step').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=instruction]').textContent.startsWith('Press the blue'));
  assert.ok(await page.getByTestId('prev-step').isHidden(), 'no step before step 1');
  await page.getByTestId('done').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=instruction]').textContent.startsWith('Now press the graph'));
  assert.equal(run.requests.length, asked, 'no request for Previous / Next');
  assert.ok(run.overlayPixelsStep2 > 500, 'step 2 arrow drawn');
  await page.screenshot({ path: join(OUT, '03-step2.png'), fullPage: true });

  // I'm stuck → a photo of where they are stuck → retake / Speak / Ask → the typed problem goes to rescue as action help.
  await page.getByTestId('not-sure').click();
  await page.waitForFunction(() => document.getElementById('says-text').textContent.startsWith('Show me where you are stuck'));
  assert.ok(await page.locator('#cam-card').isVisible(), 'stuck: the camera is back');
  assert.ok(await page.getByTestId('shutter').isVisible(), 'stuck: take a photo first');
  assert.ok(await page.getByTestId('ask-input').isHidden(), 'stuck: Speak / Ask come after the photo');
  assert.ok(await page.getByTestId('back-step').isVisible(), 'stuck: a way back to the step');
  assert.equal(await page.locator('#mic').textContent(), 'Speak', 'no listening until Speak is tapped');
  await page.getByTestId('shutter').click();
  await page.waitForFunction(() => document.getElementById('says-text').textContent.startsWith("Tell me what's wrong"));
  assert.ok(await page.getByTestId('retake').isVisible(), 'stuck: retake the photo');
  assert.ok(await page.getByTestId('ask-input').isVisible(), 'stuck: Speak / Ask now');
  await page.screenshot({ path: join(OUT, '03a-stuck.png'), fullPage: true });
  await page.getByTestId('ask-input').fill('I cannot find the graph key');
  await page.getByTestId('ask-send').click();
  await page.waitForFunction(() => document.querySelector('[data-testid=instruction]').textContent.startsWith('Press graph once more'));
  assert.ok(await page.getByTestId('diagram').isVisible(), 'back to the guide after the fix step');
  await page.screenshot({ path: join(OUT, '03b-not-sure.png'), fullPage: true });

  await page.getByTestId('done').click();
  await page.waitForFunction(() => document.querySelector('#run-screen').dataset.phase === 'done'); // BoB waits for Finish; it does not leave by itself
  assert.equal((await page.getByTestId('done').textContent()).trim(), 'Finish');
  for (let i = 0; i < 50 && run.steps.length < 5; i++) await page.waitForTimeout(20); // the response listener records it async
  assert.equal(run.steps.at(-1).status, 'done');
  assert.ok((await instruction.textContent()).length > 0, 'done message shown');
  await page.screenshot({ path: join(OUT, '04-done.png'), fullPage: true });
  await page.getByTestId('done').click(); // Finish: back to the camera
  await page.waitForFunction(() => document.querySelector('#run-screen').dataset.phase === 'camera');

  assert.deepEqual(run.steps.map((s) => s.status), ['ready', 'step', 'step', 'step', 'done']);
  const modelRoutes = provider.routes().filter((r) => !['speak', 'draw', 'keys'].includes(r)); // speak = TTS; draw + keys run in the background
  assert.equal(provider.routes().filter((r) => r === 'draw').length, 1, 'the device is drawn once');
  assert.deepEqual(modelRoutes, ['spot', 'fetch', 'slice', 'slice', 'slice', 'rescue', 'slice'], 'no photo check (verify) on Done');
  const helpBody = JSON.parse(run.requests.find((b) => b.action === 'help') ? JSON.stringify(run.requests.find((b) => b.action === 'help')) : '{}');
  assert.equal(helpBody.user_text, 'I cannot find the graph key');
  assert.ok(helpBody.hasImage, "I'm stuck sends the camera photo");
  assert.equal(helpBody.at_step, 2, 'help names the step on screen');
  assert.ok(run.requests.filter((b) => b.action === 'done').every((b) => !b.hasImage), "I'm done sends no photo");
  assert.deepEqual(errors, [], 'no page errors');
  run.routes = provider.routes();

  run.result = 'pass';
  console.log("e2e PASS: photo → empty Ask → picture + what do you need → ask → numbered rings → I'm done → step 2 → previous / next → I'm stuck (photo, then Ask) → fix → I'm done → done");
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
