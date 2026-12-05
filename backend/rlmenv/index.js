// The MIT RLM engine (Zhang, Kraska & Khattab, 2025): the guide sits in a Python REPL variable; the root model only sees
// metadata, writes code to slice and grep it, and may call a cheap sub-model on a slice. Each iteration is one fresh call.
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RLM } from '../config/models.js';
import { BobError } from '../contracts/errors.js';
import { log } from '../contracts/log.js';
import { data, UNTRUSTED_RULE } from '../contracts/prompt.js';
import { obj, str } from '../contracts/common.js';

const REPL = new URL('./repl.py', import.meta.url).pathname;

// Refused before exec; the refusal goes back to the model as the output so it can try again.
export const BANNED = /\bimport\b|__|\bopen\b|\bexec\b|\beval\b|\bcompile\b|\bglobals\b|\bgetattr\b|\bos\.|\bsys\./;

// Heading-like lines: numbered sections, markdown headings, short ALL-CAPS lines, short lines ending in ':'.
export function guideMeta(text, max = RLM.headings) {
  const lines = text.split('\n');
  const headings = [];
  for (let i = 0; i < lines.length && headings.length < max; i++) {
    const s = lines[i].trim();
    if (s.length < 3 || s.length > 80) continue;
    if (/^#{1,4}\s|^\d+(\.\d+)*\s+[A-Za-z]|^[A-Z0-9][A-Z0-9 &/\-]{3,}$|:$/.test(s)) headings.push(`${i + 1}: ${s}`);
  }
  return { chars: text.length, lines: lines.length, headings };
}

// One python3 process per RLM run, so variables persist between iterations like a real REPL.
export async function openRepl(guideText, { subQuery, replMs = RLM.replMs, maxSubCalls = RLM.maxSubCalls, python = 'python3' } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'bob-rlm-'));
  const file = join(dir, 'guide.txt');
  await writeFile(file, guideText);
  let proc;
  let buffer = '';
  let waiting = null; // { resolve, timer, remaining, started }
  let subCalls = 0;
  let broken = ''; // set when python cannot start at all

  const start = () => {
    const me = (proc = spawn(python, ['-I', '-S', REPL, file], { cwd: dir, env: {}, stdio: ['pipe', 'pipe', 'pipe'] }));
    buffer = '';
    me.stdout.on('data', (chunk) => {
      buffer += chunk;
      let nl;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 1);
        onLine(line);
      }
    });
    // A process killed after a timeout exits late; only the current one may end a run.
    me.on('exit', () => me === proc && finish({ output: '', error: 'the REPL stopped' }));
    me.on('error', (e) => {
      if (me !== proc) return;
      broken = `python3 could not start (${e.code ?? e.message})`;
      finish({ output: '', error: broken });
    });
    me.stdin.on('error', () => {}); // writing to a dead REPL must not crash the server
  };

  const arm = () => {
    waiting.started = Date.now();
    waiting.timer = setTimeout(() => {
      proc.kill('SIGKILL');
      finish({ output: '', error: `timed out after ${replMs / 1000} s; variables were reset` });
      start();
    }, waiting.remaining);
  };

  function finish(result) {
    if (!waiting) return;
    clearTimeout(waiting.timer);
    const { resolve } = waiting;
    waiting = null;
    resolve(result);
  }

  async function onLine(line) {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (msg.done) return finish(msg.done);
    if (msg.llm_query && waiting) {
      // The sub-model's time does not count against the 3 s code limit.
      clearTimeout(waiting.timer);
      waiting.remaining -= Date.now() - waiting.started;
      let answer;
      if (++subCalls > maxSubCalls) answer = `llm_query limit reached (${maxSubCalls} per run); work with what you have`;
      else {
        try {
          answer = await subQuery(msg.llm_query.question, msg.llm_query.text);
        } catch (e) {
          answer = `llm_query failed: ${e.code ?? 'error'}`;
        }
      }
      if (!waiting) return;
      proc.stdin.write(JSON.stringify({ answer }) + '\n');
      arm();
    }
  }

  start();
  return {
    subCalls: () => subCalls,
    run(code) {
      if (BANNED.test(code)) {
        return Promise.resolve({ output: '', error: 'refused: code may not contain import, __, open, exec, eval, compile, globals, getattr, os. or sys.' });
      }
      if (broken) return Promise.resolve({ output: '', error: broken });
      return new Promise((resolve) => {
        waiting = { resolve, remaining: replMs };
        proc.stdin.write(JSON.stringify({ code }) + '\n');
        arm();
      });
    },
    async close() {
      proc.removeAllListeners('exit');
      proc.kill('SIGKILL');
      await rm(dir, { recursive: true, force: true });
    },
  };
}

const SYSTEM = `${UNTRUSTED_RULE}
You guide a person through using or fixing a home device, one step at a time, by looking at their photo.
The device's guide is NOT in this prompt. It is in a Python variable GUIDE_TEXT inside a REPL. You see only its size and headings.
Each turn, either:
- write short Python in "code" to read the parts you need (slice lines, re.search, print a few lines). Only printed text comes back to you, at most ${RLM.outputChars} characters, so print only the 25 to 40 lines that matter. You may call llm_query(question, text) on a slice to have a helper summarise it (at most ${RLM.maxSubCalls} calls). Allowed: GUIDE_TEXT, re, print, len, range, enumerate, min, max, sorted, str, int, list, dict, set, llm_query. Never write the words import, open, exec, eval, compile, globals, getattr, os., sys. or a double underscore, even inside strings (write 'o[p]en' in a regex instead);
- or, once you know enough, leave "code" empty and give "step".
The step: one action only (pressing a short run of buttons, like 2nd then MATRIX, counts as one action), plain short English, at most 20 words a sentence. Describe buttons by look and position ("the blue 2nd button, top left").
target_box is [ymin, xmin, ymax, xmax] in thousandths (0-1000) of the photo, around the one thing to touch; [] if nothing on the photo to point at.
arrow_direction is where the arrow comes from: top-left, top, top-right, left, right, bottom-left, bottom, bottom-right, or none.
expected_result says what the next photo should show if the step worked.
finished: true only when the goal is reached (the steps already done complete it, or the photo shows it) and no step is left; then instruction_text says so in one short line, target_box is [] and keys is [].
keys: if the task lists buttons_on_picture, the ids of the buttons this step presses, in press order (at most 6); [] if none. All of a step's buttons are on one face (the list says when a button is not on the front).
view: the face this step's buttons are on (front unless the step needs another face). The person is looking at face_in_hand_now. If the step needs a different face, the instruction starts with the turn, for example "Turn the case over." and view names that face. If that face is in faces_not_drawn_yet, give it as view and keys [] (BoB draws it); if it is already on the picture, give its buttons in keys.
Never tell anyone to open the device, touch mains wiring, or reset passwords or accounts.`;

const FALLBACK_SYSTEM = `${UNTRUSTED_RULE}
You guide a person through using or fixing a home device, one step at a time, by looking at their photo.
No written guide exists for this device: work only from the labels, symbols and screen visible in the photo. Leave "code" empty and give "step".
The step: one action only (pressing a short run of buttons, like 2nd then MATRIX, counts as one action), plain short English, at most 20 words a sentence. Describe buttons by look and position.
target_box is [ymin, xmin, ymax, xmax] in thousandths (0-1000) of the photo; [] if nothing to point at.
arrow_direction is where the arrow comes from: top-left, top, top-right, left, right, bottom-left, bottom, bottom-right, or none.
expected_result says what the next photo should show if the step worked.
finished: true only when the goal is reached (the steps already done complete it, or the photo shows it) and no step is left; then instruction_text says so in one short line, target_box is [] and keys is [].
keys: if the task lists buttons_on_picture, the ids of the buttons this step presses, in press order (at most 6); [] if none. All of a step's buttons are on one face (the list says when a button is not on the front).
view: the face this step's buttons are on (front unless the step needs another face). The person is looking at face_in_hand_now. If the step needs a different face, the instruction starts with the turn, for example "Turn the case over." and view names that face. If that face is in faces_not_drawn_yet, give it as view and keys [] (BoB draws it); if it is already on the picture, give its buttons in keys.
Never tell anyone to open the device, touch mains wiring, or reset passwords or accounts.`;

// A guide that fits in one prompt is sent whole: one model call instead of the REPL loop's several. The RLM keeps the long ones.
const INLINE_SYSTEM = `${UNTRUSTED_RULE}
You guide a person through using or fixing a home device, one step at a time, by looking at their photo.
The device's written guide is given below as "guide". Use it for what to do; use the photo for where the person is now.
The step: one action only (pressing a short run of buttons, like 2nd then MATRIX, counts as one action), plain short English, at most 20 words a sentence. Describe buttons by look and position ("the blue 2nd button, top left").
target_box is [ymin, xmin, ymax, xmax] in thousandths (0-1000) of the photo, around the one thing to touch; [] if nothing on the photo to point at.
arrow_direction is where the arrow comes from: top-left, top, top-right, left, right, bottom-left, bottom, bottom-right, or none.
expected_result says what the next photo should show if the step worked.
finished: true only when the goal is reached (the steps already done complete it, or the photo shows it) and no step is left; then instruction_text says so in one short line, target_box is [] and keys is [].
keys: if the task lists buttons_on_picture, the ids of the buttons this step presses, in press order (at most 6); [] if none. All of a step's buttons are on one face (the list says when a button is not on the front).
view: the face this step's buttons are on (front unless the step needs another face). The person is looking at face_in_hand_now. If the step needs a different face, the instruction starts with the turn, for example "Turn the case over." and view names that face. If that face is in faces_not_drawn_yet, give it as view and keys [] (BoB draws it); if it is already on the picture, give its buttons in keys.
Never tell anyone to open the device, touch mains wiring, or reset passwords or accounts.`;

const SUB_SCHEMA = obj({ answer: str(2000) });

// Returns { step, iters, sliceChars, guideChars }. `badge` is the guide's source badge and overrides the model's.
export async function runRlm({ route, subRoute, guideText, fallback, badge, image, task, stepSchema, maxIters, stage, inlineChars = RLM.inlineChars }, ctx) {
  const schema = obj({ code: str(2000), step: stepSchema }, ['code']);
  const where = { component: route, stage };
  const finalStep = (step) => ({ ...step, source_badge: badge });

  if (fallback) {
    const { data: out } = await ctx.callModel(
      { route, system: FALLBACK_SYSTEM, parts: [{ image }, { text: data('task', task) }], schema },
      { stage, note: 'visual fallback, no guide' },
    );
    if (!out.step) throw new BobError('bad_output', 'visual fallback gave no step', where);
    return { step: finalStep(out.step), iters: 1, sliceChars: 0, guideChars: 0 };
  }

  if (guideText.length <= inlineChars) {
    const { data: out } = await ctx.callModel(
      { route, system: INLINE_SYSTEM, parts: [{ image }, { text: data('task', task) }, { text: data('guide', guideText) }], schema: obj({ step: stepSchema }) },
      { stage, note: `guide in the prompt, ${guideText.length} chars` },
    );
    if (!out.step) throw new BobError('bad_output', 'no step from the guide', where);
    return { step: finalStep(out.step), iters: 1, sliceChars: guideText.length, guideChars: guideText.length };
  }

  const meta = guideMeta(guideText);
  const repl = await openRepl(guideText, {
    subQuery: async (question, text) => {
      const { data: out } = await ctx.callModel(
        { route: subRoute, system: `${UNTRUSTED_RULE}\nAnswer the question about the text in a few short lines.`, parts: [{ text: data('question', question) + '\n' + data('text', text) }], schema: SUB_SCHEMA },
        { stage, note: `llm_query on ${text.length} chars` },
      );
      return out.answer;
    },
  });
  const transcript = [];
  let sliceChars = 0;
  try {
    for (let iter = 1; iter <= maxIters; iter++) {
      const last = iter === maxIters;
      const parts = [
        { image },
        { text: data('task', task) },
        { text: data('guide_metadata', { GUIDE_TEXT_chars: meta.chars, GUIDE_TEXT_lines: meta.lines, headings: meta.headings }) },
        { text: data('transcript', transcript.length ? transcript : 'nothing run yet') },
        { text: last ? 'This is your last turn: answer now with step, no code.' : `Turn ${iter} of ${maxIters}.` },
      ];
      const { data: out } = await ctx.callModel(
        { route, system: SYSTEM, parts, schema },
        { stage, note: `iter ${iter} slice ${sliceChars}/${meta.chars} chars` },
      );
      const code = (out.code ?? '').trim();
      if (!code || last) {
        if (!out.step) throw new BobError('bad_output', 'no code and no step', where);
        return { step: finalStep(out.step), iters: iter, sliceChars, guideChars: meta.chars };
      }
      const { output, error } = await repl.run(code);
      const shown = (output + (error ? `\nERROR: ${error}` : '')).slice(0, RLM.outputChars);
      sliceChars += output.slice(0, RLM.outputChars).length;
      log(route, stage, `iter ${iter} code: ${code.replace(/\s+/g, ' ').slice(0, 200)} -> ${shown.length} chars`);
      transcript.push({ code, output: shown || '(printed nothing)' });
    }
    throw new BobError('bad_output', 'ran out of turns', where);
  } finally {
    await repl.close();
  }
}
