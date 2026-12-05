import test from 'node:test';
import assert from 'node:assert/strict';
import { S } from './strings.js';

test('every string is non-empty', () => {
  for (const [k, v] of Object.entries(S)) assert.ok(typeof v === 'string' && v.trim(), k);
});

test('Check In is labelled "Check In"', () => {
  assert.equal(S.checkIn, 'Check In');
});
