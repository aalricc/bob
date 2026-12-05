import test from 'node:test';
import assert from 'node:assert/strict';
import { toView, drawArrow, drawMarks } from './app.js';

function fakeCtx() {
  const calls = [];
  return new Proxy({ calls }, {
    get: (t, k) => (k in t ? t[k] : (...a) => calls.push([k, ...a])),
    set: () => true,
  });
}

test('toView maps a step reply', () => {
  const v = toView({ session_id: 's', status: 'step', step_number: 2, instruction_text: 'Press 2nd.',
    target_box: [1, 2, 3, 4], arrow_direction: 'top', source_badge: 'Official Manual', trace: [{ stage: 2 }] });
  assert.equal(v.message, 'Press 2nd.');
  assert.deepEqual(v.step, { n: 2 });
  assert.deepEqual(v.arrow.box, [1, 2, 3, 4]);
  assert.equal(v.canDone, true);
  assert.equal(v.canAsk, true);
  assert.equal(v.speak, 'Press 2nd.');
  assert.equal(v.badge, 'Official Manual');
  assert.equal(v.judge.calls.length, 1);
});

test('toView shows message and no arrow for done/need_photo/stopped', () => {
  for (const status of ['done', 'need_photo', 'stopped']) {
    const v = toView({ status, message: 'msg', target_box: [1, 2, 3, 4] });
    assert.equal(v.message, 'msg');
    assert.deepEqual(v.arrow.box, []);
    assert.equal(v.canDone, false);
  }
});

test('drawArrow: nothing for an empty box', () => {
  const c = fakeCtx();
  assert.equal(drawArrow(c, [], 'top', 1000, 1000), null);
  assert.deepEqual(c.calls.map((x) => x[0]), ['clearRect']);
});

test('drawArrow: direction wins, else the side with more room', () => {
  assert.equal(drawArrow(fakeCtx(), [800, 400, 900, 500], 'top-left', 1000, 1000), 'top');
  assert.equal(drawArrow(fakeCtx(), [100, 400, 200, 500], 'bottom', 1000, 1000), 'bottom');
  assert.equal(drawArrow(fakeCtx(), [100, 400, 200, 500], 'left', 1000, 1000), 'bottom');
  assert.equal(drawArrow(fakeCtx(), [800, 400, 900, 500], 'none', 1000, 1000), 'top');
  assert.equal(drawArrow(fakeCtx(), [20, 400, 80, 500], 'top', 1000, 1000), 'bottom', 'no room above: flips');
});

test('fitJpeg steps quality down, then 800px, until under the limit', async () => {
  const { fitJpeg, clip } = await import('./app.js');
  const tried = [];
  // A noisy photo: size grows with side² and quality.
  const encode = (side, q) => { tried.push([side, q]); return 'x'.repeat(Math.round((side * side * q) / 2)); };
  const out = fitJpeg(encode, 1024, 390000);
  assert.ok(out.length <= 390000);
  assert.deepEqual(tried, [[1024, 0.85], [1024, 0.7]]); // 445k → 367k
  tried.length = 0;
  const big = fitJpeg((side, q) => { tried.push([side, q]); return 'x'.repeat(side === 800 && q === 0.55 ? 100 : 500000); }, 1024, 390000);
  assert.equal(big.length, 100);
  assert.deepEqual(tried.at(-1), [800, 0.55]);
  assert.equal(fitJpeg(() => 'x'.repeat(500000), 640, 390000).length, 500000, 'nothing fits: smallest tried');
  assert.equal(clip('a'.repeat(400)).length, 280);
  assert.equal(clip(undefined), '');
});

test('drawMarks rings each button; numbers 1, 2… only when a step presses more than one', () => {
  const one = fakeCtx();
  drawMarks(one, [[500, 50, 540, 200]], 800, 1000);
  assert.equal(one.calls.filter(([k]) => k === 'ellipse').length, 1);
  assert.equal(one.calls.filter(([k]) => k === 'fillText').length, 0);
  const two = fakeCtx();
  drawMarks(two, [[500, 50, 540, 200], [600, 50, 640, 200]], 800, 1000);
  assert.deepEqual(two.calls.filter(([k]) => k === 'fillText').map(([, t]) => t), ['1', '2']);
});

test('toView carries the device picture and its marks for a step only', () => {
  assert.deepEqual(toView({ status: 'step', diagram: '/api/diagram/x.jpg', marks: [[1, 2, 3, 4]] }).marks, [[1, 2, 3, 4]]);
  const ready = toView({ status: 'ready', diagram: '/api/diagram/x.jpg', marks: [[1, 2, 3, 4]] });
  assert.equal(ready.diagram, '/api/diagram/x.jpg');
  assert.deepEqual(ready.marks, []);
});
