import test from 'node:test';
import assert from 'node:assert/strict';
import { toView, drawArrow } from './app.js';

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
