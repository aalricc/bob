// The promo narrator, voiced by ElevenLabs (eleven_v4). Key: ELEVENLABS_API_KEY in .env, loaded by `npm run voice`.
//   npm run voice              -> out/vo/t1..t7.mp3 in George (JBFqnCBsd6RMkjVDRZzb), a warm British narrator
//   npm run voice -- <voiceId> -> the same lines in another premade voice
// Raw takes: trim silence + resample to 48 kHz into public/vo/t*.wav, then retime src/theme.ts CUE.
import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';
import { mkdir, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';

const VOICE = process.argv[2] ?? 'JBFqnCBsd6RMkjVDRZzb';
// v4 takes delivery from audio tags, ellipses (pauses) and CAPS (emphasis); "Bob" so it is said as a name.
const LINES = [
  ['t1', '[curious] Have you ever asked a chatbot how to fix something... [sighs] and it gave you a WALL of text?'],
  ['t2', '[playful] Can we fix it?'],
  ['t3', '[excited] Yes! Bob, can!'], // the comma stops "Bob can" running together
  ['t4', '[warmly] Bob sees your device... and shows you WHERE... WHAT... and WHEN to press.'],
  ['t5', '[gently] One step at a time... with patience.'],
  ['t6', '[playful] Stuck? [encouraging] Show it to Bob. Tell Bob. [excited] And it finds the fix!'],
  ['t7', '[warmly] With Bob, no more walls of text. [cheerfully] Just follow the circles.'],
];

const client = new ElevenLabsClient();
await mkdir('out/vo', { recursive: true });
for (const [i, [id, text]] of LINES.entries()) {
  const audio = await client.textToSpeech.convert(VOICE, {
    text,
    modelId: 'eleven_v4',
    outputFormat: 'mp3_44100_128', // wav_44100 needs the Pro tier
    voiceSettings: { stability: 0.4, similarityBoost: 0.75 }, // lower stability = more expressive
    previousText: LINES[i - 1]?.[1], // stitching keeps one tone across the separate lines
    nextText: LINES[i + 1]?.[1],
  });
  await writeFile(`out/vo/${id}.mp3`, await buffer(Readable.fromWeb(audio)));
  console.log(`out/vo/${id}.mp3`);
}
