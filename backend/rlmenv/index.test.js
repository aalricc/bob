import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProxy } from '../proxy/index.js';
import { STEP } from '../contracts/common.js';
import { createScripted } from '../../tests/fixtures/scripted-provider.js';
import { guideMeta, openRepl, runRlm } from './index.js';

const GUIDE = Array.from({ length: 5000 }, (_, i) => (i % 500 === 0 ? `SECTION ${i / 500}` : `line ${i + 1}: press key ${i % 37}`)).join('\n');
const STEP1 = { step_number: 1, instruction_text: 'Press the ON key, bottom left.', target_box: [800, 50, 900, 150], arrow_direction: 'bottom-left', source_badge: 'Web Guide', expected_result: 'The screen lights up.' };

test('guideMeta lists headings with line numbers', () => {
  const meta = guideMeta(GUIDE);
  assert.equal(meta.lines, 5000);
  assert.equal(meta.headings[1], '501: SECTION 1');
  assert.ok(meta.headings.length <= 60);
});

test('real python3: slices a 5,000-line guide to 40 lines or fewer, and llm_query round-trips', async () => {
  const asked = [];
  const repl = await openRepl(GUIDE, { subQuery: async (q, t) => (asked.push([q, t]), `summary of ${t.split('\n').length} lines`) });
  try {
    const sliced = await repl.run("lines = GUIDE_TEXT.split('\\n')\nfor l in lines[500:530]: print(l)");
    assert.equal(sliced.error, '');
    assert.ok(sliced.output.trim().split('\n').length <= 40);
    assert.match(sliced.output, /^SECTION 1/);
    // Variables persist between runs, like a REPL.
    const sub = await repl.run("print(llm_query('what keys?', '\\n'.join(lines[500:510])))");
    assert.equal(sub.output.trim(), 'summary of 10 lines');
    assert.equal(asked.length, 1);
  } finally {
    await repl.close();
  }
});

test('banned code is refused before exec; builtins are limited; runaway code is cut off', async () => {
  const repl = await openRepl('x', { subQuery: async () => '', replMs: 500 });
  try {
    assert.match((await repl.run('import os\nprint(os.getcwd())')).error, /^refused/);
    assert.match((await repl.run("print(().__class__)")).error, /^refused/);
    assert.match((await repl.run("f = type")).error, /NameError/);
    assert.match((await repl.run('while True: pass')).error, /timed out/);
    assert.equal((await repl.run("print(len(GUIDE_TEXT))")).output.trim(), '1'); // restarted after the kill
  } finally {
    await repl.close();
  }
});

test('llm_query is capped at 3 calls per run', async () => {
  const repl = await openRepl('x', { subQuery: async () => 'ok' });
  try {
    const { output } = await repl.run("for i in range(5): print(llm_query('q', 't'))");
    assert.deepEqual(output.trim().split('\n').map((s) => s.startsWith('ok') ? 'ok' : 'cap'), ['ok', 'ok', 'ok', 'cap', 'cap']);
  } finally {
    await repl.close();
  }
});

test('runRlm: one code iteration, then a final step; the trace note shows the slice size', async () => {
  const provider = createScripted({ slice: [{ code: "print(GUIDE_TEXT.split('\\n')[0])" }, { code: '', step: STEP1 }] });
  const rows = [];
  const { callModel } = createProxy({ provider });
  const ctx = { callModel: (r, m) => callModel(r, { ...m, onTrace: (row) => rows.push(row) }) };
  const out = await runRlm({ route: 'slice', subRoute: 'rlm.sub', guideText: GUIDE, badge: 'Official Manual', image: 'AAAA', task: { goal: 'turn on' }, stepSchema: STEP, maxIters: 4, stage: 4, inlineChars: 0 }, ctx);
  assert.equal(out.iters, 2);
  assert.equal(out.step.source_badge, 'Official Manual');
  assert.equal(out.sliceChars, 'SECTION 0\n'.length);
  assert.ok(!JSON.stringify(provider.calls).includes('line 4999'), 'the guide never enters a prompt');
  assert.match(provider.calls[1].parts[3].text, /SECTION 0/);
  assert.ok(rows.some((r) => r.status === 'ok' && /iter 2 slice 10\/\d+ chars/.test(r.note)));
});

test('runRlm: a guide that fits goes into one prompt, one call, no REPL', async () => {
  const provider = createScripted({ slice: { step: STEP1 } });
  const { callModel } = createProxy({ provider });
  const out = await runRlm({ route: 'slice', subRoute: 'rlm.sub', guideText: 'line 1: press ON', badge: 'Official Manual', image: 'AAAA', task: { goal: 'turn on' }, stepSchema: STEP, maxIters: 4, stage: 4 }, { callModel });
  assert.equal(provider.calls.length, 1);
  assert.match(JSON.stringify(provider.calls[0].parts), /line 1: press ON/);
  assert.equal(out.iters, 1);
  assert.equal(out.step.source_badge, 'Official Manual');
});

test('runRlm visual fallback makes one call and starts no REPL', async () => {
  const provider = createScripted({ slice: { code: '', step: STEP1 } });
  const { callModel } = createProxy({ provider });
  const out = await runRlm({ route: 'slice', subRoute: 'rlm.sub', fallback: true, badge: 'Reading your device', image: 'AAAA', task: {}, stepSchema: STEP, maxIters: 4, stage: 4 }, { callModel });
  assert.equal(provider.calls.length, 1);
  assert.equal(out.step.source_badge, 'Reading your device');
});

test('a missing python3 gives an error result, not a crash', async () => {
  const repl = await openRepl('x', { subQuery: async () => '', python: '/nonexistent/python3' });
  try {
    assert.match((await repl.run('print(1)')).error, /python3 could not start/);
    assert.match((await repl.run('print(2)')).error, /python3 could not start/);
  } finally {
    await repl.close();
  }
});

test('sandbox: no path from re to sys/os; a memory bomb fails inside the REPL', async () => {
  const repl = await openRepl('abc', { subQuery: async () => '' });
  try {
    assert.match((await repl.run("x = re.enum")).error, /AttributeError/);
    assert.match((await repl.run("x = re.functools")).error, /AttributeError/);
    assert.equal((await repl.run("print(len(re.findall('b', GUIDE_TEXT)))")).output.trim(), '1');
    if (process.platform === 'linux') assert.match((await repl.run("s = 'x' * (2 ** 31)")).error, /MemoryError/); // macOS ignores the cap
    assert.equal((await repl.run("print('still alive')")).output.trim(), 'still alive');
  } finally {
    await repl.close();
  }
});
