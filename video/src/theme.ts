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
// Narrator: ElevenLabs eleven_v4, voice George (warm British storyteller); see voice.mjs.
export const CUE = {
  vo1: 10, // "Have you ever asked a chatbot how to fix something... and it gave you a WALL of text?" 5.93 s
  chat: 56, // device cuts end, the chat window takes over
  ask: 220, // black card "Can we fix it?"
  vo2: 224, // 1.00 s
  can: 262, // "Yes! BoB, can!" with the wordmark slam + impact hit on "BoB"
  vo3: 262, // 1.98 s
  sees: 340, // device + where / what / when
  vo4: 350, // "BoB sees your device... and shows you WHERE... WHAT... and WHEN to press." 4.90 s
  phone: 550, // the real app capture slot
  vo5: 560, // "One step at a time... with patience." 2.60 s
  vo6: 668, // "Stuck? Show it to BoB. Tell BoB. And it finds the fix!" 4.45 s
  close: 830,
  vo7: 845, // "With BoB, no more walls of text. Just follow the circles." 4.22 s
  end: 1050,
};
