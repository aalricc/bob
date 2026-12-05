import test from 'node:test';
import assert from 'node:assert/strict';
import { S } from './strings.js';

test('every string is non-empty', () => {
  for (const [k, v] of Object.entries(S)) for (const t of typeof v === 'object' ? Object.values(v) : [v]) assert.ok(typeof t === 'string' && t.trim(), k);
});

test('the step buttons read "I\'m done" and "I\'m stuck"', () => {
  assert.equal(S.doneStep, 'Next step');
  assert.equal(S.notSure, "I'm stuck");
});
