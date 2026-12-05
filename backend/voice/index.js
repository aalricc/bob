// Gemini voice: text to speech straight from the provider, speech to text as one `listen` route call.
import { obj, str } from '../contracts/common.js';
import { BobError } from '../contracts/errors.js';
import { UNTRUSTED_RULE } from '../contracts/prompt.js';

const AUDIO_TYPES = /^audio\/(webm|ogg|wav|m4a|mpeg|mp3|aac|flac)$/;
const SYSTEM = `${UNTRUSTED_RULE}\nWrite down exactly what the person says in the recording, as plain text. If nothing is said, return "".`;

// Returns undefined when the provider cannot speak, so the server simply has no voice routes.
export function createVoice({ provider, callModel }) {
  if (!provider.speak) return undefined;
  return {
    speak: (text) => provider.speak(text),
    async listen(audio, type) {
      // Safari records audio/mp4; Gemini's list names the same container audio/m4a.
      const mime = String(type).split(';')[0].trim().replace(/^audio\/mp4$/, 'audio/m4a');
      if (!AUDIO_TYPES.test(mime) || !audio.length) throw new BobError('bad_request', `not an audio recording (${mime})`, { component: 'listen' });
      const { data } = await callModel({ route: 'listen', system: SYSTEM, parts: [{ audio: Buffer.from(audio).toString('base64'), mime }], schema: obj({ text: str(300) }) }, { stage: 1 });
      return data.text;
    },
  };
}
