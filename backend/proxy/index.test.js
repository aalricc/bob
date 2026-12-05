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

test('model output longer than a schema limit is trimmed, not refused; a wrong-length box is still refused', async () => {
  const long = 'x'.repeat(130000);
  const { callModel } = createProxy({ provider: provider([JSON.stringify({ answer: long })]) });
  assert.equal((await callModel({ route: 'spot', parts: [], schema })).data.answer.length, 20);
  const { BOX } = await import('../contracts/common.js');
  const boxSchema = obj({ box: BOX });
  const bad = createProxy({ provider: provider(['{"box":[1,2,3,4,5]}', '{"box":[1,2,3]}']) });
  await assert.rejects(bad.callModel({ route: 'spot', parts: [], schema: boxSchema }), { code: 'bad_output' });
});
