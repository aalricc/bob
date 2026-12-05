import { test } from 'node:test';
import assert from 'node:assert/strict';
import { obj, str } from '../contracts/common.js';
import { createProxy } from './index.js';

const schema = obj({ answer: str(20) });
const provider = (replies) => ({ name: 'fixture', send: async () => { const r = replies.shift(); if (r === 'hang') return new Promise(() => {}); return { text: r }; } });

test('one retry on malformed JSON, then bad_output', async () => {
  const rows = [];
  const { callModel } = createProxy({ provider: provider(['nope', '{"answer":"hi"}']) });
  const { data } = await callModel({ route: 'spot', parts: [], schema }, { stage: 2, onTrace: (r) => rows.push(r.status) });
  assert.equal(data.answer, 'hi');
  assert.deepEqual(rows, ['running', 'retry', 'ok']);
  const twice = createProxy({ provider: provider(['nope', '{"answer":5}']) });
  await assert.rejects(twice.callModel({ route: 'spot', parts: [], schema }), { code: 'bad_output' });
});

test('one retry when slow, then slow; unknown routes are refused', async () => {
  const { callModel } = createProxy({ provider: provider(['hang', '{"answer":"late"}']) });
  assert.equal((await callModel({ route: 'spot', parts: [], schema })).data.answer, 'late');
  const stuck = createProxy({ provider: provider(['hang', 'hang']) });
  await assert.rejects(stuck.callModel({ route: 'spot', parts: [], schema }), { code: 'slow' });
  await assert.rejects(stuck.callModel({ route: 'nope', parts: [], schema }), { code: 'bad_request' });
});
