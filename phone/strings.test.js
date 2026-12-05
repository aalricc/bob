import test from 'node:test';
import assert from 'node:assert/strict';
import { S } from './strings.js';

test('every string is non-empty', () => {
  for (const [k, v] of Object.entries(S)) assert.ok(typeof v === 'string' && v.trim(), k);
});

test('the step buttons read "I\'m done, go to next step" and "I\'m stuck"', () => {
  assert.equal(S.doneStep, "I'm done, go to next step");
  assert.equal(S.notSure, "I'm stuck");
});
