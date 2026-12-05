import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createVoice } from './index.js';

const fakeProvider = (designs) => {
  const calls = { design: 0, speak: [] };
  return {
    calls,
    designVoice: async () => {
      calls.design++;
      const next = designs.shift();
      if (next instanceof Error) throw next;
      return next;
    },
    speak: async (text, opts) => (calls.speak.push(opts.voiceId), { audio: Buffer.from('RIFF'), mime: 'audio/wav' }),
  };
};

test('the Singaporean voice is designed once, saved, and reused across restarts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bob-voice-'));
  const p = fakeProvider(['voice_sg_1']);
  const v = createVoice({ provider: p, callModel: null, guidesDir: dir });
  await v.speak('Press ON.');
  await v.speak('Press 2nd.');
  assert.equal(p.calls.design, 1);
  assert.deepEqual(p.calls.speak, ['voice_sg_1', 'voice_sg_1']);
  assert.equal(JSON.parse(await readFile(join(dir, '_voice.json'), 'utf8')).id, 'voice_sg_1');
  const again = fakeProvider([]);
  await createVoice({ provider: again, callModel: null, guidesDir: dir }).speak('Hi.');
  assert.equal(again.calls.design, 0, 'a restart reuses the saved id');
  assert.deepEqual(again.calls.speak, ['voice_sg_1']);
});

test('if voice design fails, BoB still speaks with the prebuilt voice', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bob-voice-'));
  const p = fakeProvider([new Error('refused')]);
  const v = createVoice({ provider: p, callModel: null, guidesDir: dir });
  await v.speak('Press ON.');
  await v.speak('Press 2nd.');
  assert.equal(p.calls.design, 1, 'no retry storm');
  assert.deepEqual(p.calls.speak, ['', '']);
});
