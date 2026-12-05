// BoB's real tokens, verbatim from phone/ds.css: near-black, white type, ONE yellow accent that means "look here".
export const T = {
  bg: '#0b0d10',
  card: '#15181d',
  card2: '#1c2026',
  line: '#2a2e36',
  text: '#f5f6f8',
  muted: '#8b919c',
  yellow: '#f5c518',
  font: 'system-ui, -apple-system, "SF Pro Text", "Segoe UI", Roboto, sans-serif',
};
export const FPS = 30;
export const s = (sec: number) => Math.round(sec * FPS);

// Every cue in frames (35 s). Voice starts and word landings are measured (silencedetect) from the clips in public/vo.
// Narrator: Kokoro-82M (Apache-2.0, open weights), voice bm_fable, a cheerful British male; see voice.py.
export const CUE = {
  vo1: 10, // "Have you ever asked a chatbot how to fix something? And it gave you a wall of text?" 5.40 s
  chat: 56, // device cuts end, the chat window takes over
  ask: 208, // black card "Can we fix it?"
  vo2: 212, // 1.28 s
  can: 256, // "Yes, BoB can!" with the wordmark slam + impact hit on "BoB"
  vo3: 256, // 1.92 s
  sees: 322, // device + where / what / when
  vo4: 330, // "BoB sees your device, and shows you where, what, and when to press." 5.88 s
  phone: 530, // the real app capture slot
  vo5: 536, // "One step at a time. With patience." 3.91 s
  vo6: 664, // "Stuck? Show it to BoB. Tell BoB. And it finds the fix." 5.74 s
  close: 840,
  vo7: 852, // "With BoB, no more walls of text. Just follow the circles." 4.95 s
  end: 1050,
};
