import test from 'node:test';
import assert from 'node:assert/strict';
import { S } from './strings.js';

test('every string is non-empty', () => {
  for (const [k, v] of Object.entries(S)) assert.ok(typeof v === 'string' && v.trim(), k);
});

test('the step buttons read "I\'m done" and "I\'m stuck, I need help"', () => {
  assert.equal(S.doneStep, "I'm done");
  assert.equal(S.notSure, "I'm stuck, I need help");
});
