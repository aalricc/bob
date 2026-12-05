import test from 'node:test';
import assert from 'node:assert/strict';
import { S } from './strings.js';

test('every string is non-empty', () => {
  for (const [k, v] of Object.entries(S)) assert.ok(typeof v === 'string' && v.trim(), k);
});

test('the step buttons read "Done, next step" and "I\'m not sure"', () => {
  assert.equal(S.doneStep, 'Done, next step');
  assert.equal(S.notSure, "I'm not sure");
});
