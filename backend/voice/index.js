// Gemini voice: text to speech straight from the provider, speech to text as one `listen` route call.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { VOICE } from '../config/models.js';
import { obj, str } from '../contracts/common.js';
import { log } from '../contracts/log.js';
import { BobError } from '../contracts/errors.js';
import { UNTRUSTED_RULE } from '../contracts/prompt.js';

const AUDIO_TYPES = /^audio\/(webm|ogg|wav|m4a|mpeg|mp3|aac|flac)$/;
const SYSTEM = `${UNTRUSTED_RULE}\nWrite down exactly what the person says in the recording, as plain text. If nothing is said, return "".`;

// Returns undefined when the provider cannot speak, so the server simply has no voice routes.
// One voice for good: a pinned id (BOB_VOICE_ID) wins; else the id saved next to the guides (GUIDES_DIR, a bucket on
// Cloud Run); only if neither exists is a voice designed, once. Every new design sounds different, so never redesign one.
const VOICE_FILE = '_voice.json';
const MAX_SPOKEN = 60; // lines kept in memory (a few hundred KB each at most)

export function createVoice({ provider, callModel, guidesDir, voice = VOICE, pinned = '' }) {
  if (!provider.speak) return undefined;
  let voiceId; // a promise: the designed id, or '' for the prebuilt fallback
  const spoken = new Map(); // text → its audio (a promise): a line warmed in the background is ready when the phone asks for it

  async function designed() {
    if (pinned) return pinned;
    if (!voice.design || !provider.designVoice || !guidesDir) return '';
    const file = join(guidesDir, VOICE_FILE);
    const saved = await readFile(file, 'utf8').then(JSON.parse).catch(() => null);
    if (saved?.id) return saved.id;
    const id = await provider.designVoice(voice);
    await writeFile(file, JSON.stringify({ id, prompt: voice.design.prompt, created: Date.now() }));
    log('speak', 5, `designed voice ${id} saved; pin it for good with the env var BOB_VOICE_ID=${id}`);
    return id;
  }

  async function say(text) {
    voiceId ??= designed().then(
      (id) => (log('speak', 5, `voice in use: ${id || voice.voice}`), id),
      (e) => {
        log('speak', 5, `voice design failed (${e.code ?? e.message}); using ${voice.voice}`);
        return ''; // keep the fallback for this run; a restart tries again
      },
    );
    return provider.speak(text, { voiceId: await voiceId });
  }

  return {
    speak(text) {
      if (!spoken.has(text)) {
        const pending = say(text);
        spoken.set(text, pending);
        pending.catch(() => spoken.delete(text)); // a failure is not remembered: the next ask tries again
        if (spoken.size > MAX_SPOKEN) spoken.delete(spoken.keys().next().value);
      }
      return spoken.get(text);
    },
    async listen(audio, type) {
      // Safari records audio/mp4; Gemini's list names the same container audio/m4a.
      const mime = String(type).split(';')[0].trim().replace(/^audio\/mp4$/, 'audio/m4a');
      if (!AUDIO_TYPES.test(mime) || !audio.length) throw new BobError('bad_request', `not an audio recording (${mime})`, { component: 'listen' });
      const { data } = await callModel({ route: 'listen', system: SYSTEM, parts: [{ audio: Buffer.from(audio).toString('base64'), mime }], schema: obj({ text: str(300) }) }, { stage: 1 });
      return data.text;
    },
  };
}
