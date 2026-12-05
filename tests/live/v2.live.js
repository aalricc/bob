// npm run live: a closed loop with the real key. BoB looks at a web TI-84 emulator, says a step, the harness
// clicks the key BoB pointed at, sends a new screenshot as Check In, and repeats until done (max 30 steps).
// Two cases (matrix, stats). Evidence: evidence/v2/calculator-<case>/NN-step.png (photo sent + BoB's circle and arrow) and run.json.
// npm run live -- matrix   runs one case.
// Costs real model calls: run it where the key and credits live (Antigravity).
// npm run live -- --dry   checks the parts that need no key: emulator loads, screenshot, click mapping.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from '../../backend/server.js';
import { createGemini } from '../../backend/proxy/providers/gemini.js';
import { readKey } from '../../scripts/key.js';

const EMULATOR = 'https://ti84calc.com/ti84';
// University-level tasks; each is its own case with its own evidence folder.
export const CASES = {
  matrix: { dir: 'calculator-matrix', goal: 'How do I multiply two 2x2 matrices, [[1,2],[3,4]] times [[5,6],[7,8]]?' },
  stats: { dir: 'calculator-stats', goal: 'How do I get the mean and standard deviation of 4, 8, 15, 16, 23, 42?' },
};
const MAX_STEPS = 30;
const EVIDENCE = fileURLToPath(new URL('../../evidence/v2/', import.meta.url));
// The calculator element is about 295x690 CSS px; 1.4x keeps the JPEG's long side under 1024 px.
const SCALE = 1.4;

// Per call, from the trace. The RLM note looks like `iter N slice X/Y chars`.
export function callRow(row) {
  const m = /iter (\d+) slice (\d+)\/(\d+) chars/.exec(row.note ?? '');
  return {
    stage: row.stage, route: row.route, model: row.model, level: row.level, status: row.status, ms: row.ms,
    rlm_iters: m ? Number(m[1]) : null, slice_chars: m ? Number(m[2]) : null, guide_chars: m ? Number(m[3]) : null,
    note: row.note,
  };
}

// target_box [ymin,xmin,ymax,xmax] in 0–1000 of the screenshot → page coordinates of its centre.
export function boxCentre(box, rect) {
  if (!Array.isArray(box) || box.length !== 4) return null;
  const [y0, x0, y1, x1] = box;
  return { x: rect.x + ((x0 + x1) / 2000) * rect.width, y: rect.y + ((y0 + y1) / 2000) * rect.height };
}

// Words a person (or BoB) would use for a key, from the emulator's aria-label and key id.
// A menu item picked by its number counts: "press 1 for 1-Var Stats" + the "one" key is a hit.
// 2nd functions count for their key: MATRIX is 2nd + x⁻¹, QUIT is 2nd + mode, L1 is 2nd + 1, [ ] are 2nd + × and −.
const ALIASES = {
  zero: ['0'], one: ['1', 'l1'], two: ['2', 'l2'], three: ['3', 'l3'], four: ['4'], five: ['5'], six: ['6'], seven: ['7'], eight: ['8'], nine: ['9'],
  multiply: ['×', '*', 'times', 'multiplication', 'multiply', '['], divide: ['÷', 'division'], add: ['+', 'plus'], subtract: ['−', 'minus', ']'],
  second: ['2nd'], alpha: ['alpha'], enter: ['enter', 'edit'], clear: ['clear'], negative: ['(-)', '(−)'], point: ['decimal', '.'],
  'y equals': ['y='], comma: [','], 'left parenthesis': ['('], 'right parenthesis': [')'],
  'to the negative one power': ['matrix', 'x⁻¹', 'x^-1', 'x-1', 'inverse'], statistics: ['stat', 'stats'], mode: ['mode', 'quit'],
  'left arrow': ['left'], 'right arrow': ['right', 'calc'], 'up arrow': ['up'], 'down arrow': ['down'],
};
export function isHit(label, instruction) {
  if (!label) return false;
  const text = ` ${String(instruction).toLowerCase()} `;
  const words = [label.toLowerCase(), ...(ALIASES[label.toLowerCase()] ?? [])];
  return words.some((w) => (/^[a-z0-9 ]+$/.test(w) ? new RegExp(`[^a-z0-9]${w}[^a-z0-9]`).test(text) : text.includes(w)));
}

export async function openEmulator(browser) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: SCALE })).newPage();
  await page.goto(EMULATOR, { waitUntil: 'load', timeout: 60_000 });
  const calc = page.locator('#calculatorDiv');
  await calc.waitFor({ timeout: 30_000 });
  await page.waitForTimeout(2500); // the emulator boots its ROM after load
  return { page, calc };
}

export const shoot = async (calc) => (await calc.screenshot({ type: 'jpeg', quality: 85 })).toString('base64');

// Click the centre of BoB's box and report which emulator key was under it.
export async function pressBox(page, calc, box) {
  const at = boxCentre(box, await calc.boundingBox());
  if (!at) return { clicked: false };
  const key = await page.evaluate(([x, y]) => {
    const g = document.elementFromPoint(x, y)?.closest('g[id^=TI84CE_KEY_]');
    return g ? { id: g.id, label: g.getAttribute('aria-label') } : null;
  }, [at.x, at.y]);
  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(700);
  return { clicked: true, x: Math.round(at.x), y: Math.round(at.y), key };
}

// The photo that was sent, with the circle and arrow drawn by the phone's own drawArrow.
async function drawEvidence(drawPage, image, box, direction) {
  const png = await drawPage.evaluate(async ({ image, box, direction }) => {
    const { drawArrow } = await import('/app.js');
    const img = new Image();
    img.src = `data:image/jpeg;base64,${image}`;
    await img.decode();
    const [w, h] = [img.naturalWidth, img.naturalHeight];
    const out = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const marks = Object.assign(document.createElement('canvas'), { width: w, height: h });
    drawArrow(marks.getContext('2d'), box, direction, w, h);
    const ctx = out.getContext('2d');
    ctx.drawImage(img, 0, 0);
    ctx.drawImage(marks, 0, 0);
    return out.toDataURL('image/png').split(',')[1];
  }, { image, box, direction });
  return Buffer.from(png, 'base64');
}

async function startBob(provider, guidesDir) {
  const server = createServer({ provider, guidesDir });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const bob = async (body) => {
    const res = await fetch(`${base}/api/bob`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const reply = await res.json();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${reply.code ?? ''} ${reply.error ?? ''}`);
    return reply;
  };
  return { server, base, bob };
}

// --dry: no key, no model calls.
async function dry(browser) {
  const { page, calc } = await openEmulator(browser);
  console.log('[live --dry] OK  emulator loads');

  const image = await shoot(calc);
  const r = await calc.boundingBox();
  assert.ok(image.length > 10_000, 'screenshot is a real image');
  assert.ok(Math.max(r.width, r.height) * SCALE <= 1024, `screenshot long side ${Math.max(r.width, r.height) * SCALE} px > 1024`);
  console.log(`[live --dry] OK  screenshot ${Math.round(r.width * SCALE)}x${Math.round(r.height * SCALE)} JPEG, ${Math.round(image.length * 0.75 / 1024)} KB`);

  // The box BoB would give for the "7" key, in 0–1000 of the screenshot.
  const k = await page.locator('#TI84CE_KEY_SEVEN_U_O').boundingBox();
  const box = [k.y - r.y, k.x - r.x, k.y + k.height - r.y, k.x + k.width - r.x].map((v, i) => Math.round((v / (i % 2 ? r.width : r.height)) * 1000));
  const before = await page.locator('#display').screenshot();
  const press = await pressBox(page, calc, box);
  const after = await page.locator('#display').screenshot();
  assert.equal(press.key?.label, 'seven', `clicked ${JSON.stringify(press.key)}`);
  assert.ok(!before.equals(after), 'display changed after the click');
  assert.ok(isHit(press.key.label, 'Press the 7 key, bottom left.'));
  console.log(`[live --dry] OK  click mapping: box ${JSON.stringify(box)} pressed "${press.key.label}" and the display changed`);

  // The evidence drawing path too (phone/app.js served by BoB; no model is called).
  const { server, base } = await startBob(createGemini({ apiKey: '' }), await mkdtemp(join(tmpdir(), 'bob-dry-')));
  const drawPage = await browser.newPage();
  await drawPage.goto(`${base}/api/health`);
  const file = join(tmpdir(), 'bob-live-dry-step.png');
  await writeFile(file, await drawEvidence(drawPage, image, box, 'top'));
  server.close();
  console.log(`[live --dry] OK  evidence drawing → ${file}`);
}

export async function live(browser, provider, { name = 'matrix', guidesDir } = {}) {
  const { dir, goal } = CASES[name];
  const OUT = join(EVIDENCE, dir);
  const ownDir = !guidesDir;
  guidesDir ??= await mkdtemp(join(tmpdir(), 'bob-guides-'));
  const { server, base, bob } = await startBob(provider, guidesDir);
  await mkdir(OUT, { recursive: true });
  const run = { case: name, emulator: EMULATOR, goal, guidesDir, started: new Date().toISOString(), steps: [], calls: [] };
  try {
    const { page, calc } = await openEmulator(browser);
    const drawPage = await browser.newPage();
    await drawPage.goto(`${base}/api/health`);

    let image = await shoot(calc);
    let reply = await bob({ action: 'ask', image, user_text: goal });
    for (let n = 1; ; n++) {
      run.calls.push(...(reply.trace ?? []).map((row) => ({ step: n, ...callRow(row) })));
      const name = `${String(n).padStart(2, '0')}-step.png`;
      await writeFile(join(OUT, name), await drawEvidence(drawPage, image, reply.target_box, reply.arrow_direction));
      const step = { n, image: name, ...reply, trace: undefined };
      run.steps.push(step);
      console.log(`[live] ${n}: ${reply.status} "${reply.instruction_text || reply.message}"`);
      if (reply.status !== 'step' || n >= MAX_STEPS) break;

      const press = await pressBox(page, calc, reply.target_box);
      step.click = press;
      step.hit = press.key ? isHit(press.key.label, reply.instruction_text) : false;
      console.log(`[live]    clicked ${press.key ? `"${press.key.label}"` : 'no key'}: ${step.hit ? 'hit' : 'MISS'}`);

      image = await shoot(calc);
      reply = await bob({ action: 'check_in', image, session_id: reply.session_id });
    }
    const last = run.steps.at(-1);
    run.result = last.status;
    run.hits = `${run.steps.filter((s) => s.hit).length}/${run.steps.filter((s) => 'hit' in s).length}`;
  } catch (e) {
    run.result = 'error';
    run.error = e.message;
  } finally {
    run.finished = new Date().toISOString();
    await writeFile(join(OUT, 'run.json'), JSON.stringify(run, null, 2));
    server.close();
    if (ownDir) await rm(guidesDir, { recursive: true, force: true });
  }
  console.log(`[live] ${name}: ${run.result}, ${run.steps.length} step(s), hits ${run.hits ?? '-'}, ${run.calls.length} model calls → evidence/v2/${dir}/`);
  return run.result === 'done';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const isDry = process.argv.includes('--dry');
  const apiKey = readKey();
  if (!isDry && !apiKey) {
    console.log('[live] GEMINI_API_KEY is empty: put it in .env or the environment, and run `npm run check` first. (No key? Try --dry.)');
    process.exit(1);
  }
  const browser = await chromium.launch();
  try {
    if (isDry) {
      await dry(browser);
      process.exitCode = 0;
    } else {
      // One guide cache for both cases: the second case takes the hot path, like a real second question.
      const guidesDir = process.env.GUIDES_DIR || (await mkdtemp(join(tmpdir(), 'bob-guides-')));
      const picked = process.argv.slice(2).filter((a) => CASES[a]);
      let ok = true;
      for (const name of picked.length ? picked : Object.keys(CASES)) ok = (await live(browser, createGemini({ apiKey }), { name, guidesDir })) && ok;
      if (!process.env.GUIDES_DIR) await rm(guidesDir, { recursive: true, force: true });
      process.exitCode = ok ? 0 : 1;
    }
  } catch (e) {
    console.log(`[live${isDry ? ' --dry' : ''}] FAILED ${e.message}`);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}
