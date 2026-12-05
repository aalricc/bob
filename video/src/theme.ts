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
// Narrator: Kokoro-82M (Apache-2.0, open weights), voice af_heart; see voice.py.
export const CUE = {
  vo1: 12, // "Have you ever asked a chatbot how to fix something? And it gave you a wall of text?" 4.65 s
  chat: 56, // device cuts end, the chat window takes over
  ask: 218, // black card "Can you fix it?"
  vo2: 226, // 0.88 s
  can: 280, // "BoB can." wordmark slam + impact hit
  vo3: 290, // 0.79 s
  sees: 350, // device + where / what / when
  vo4: 362, // "BoB sees your device, and shows you where, what, and when to press." 4.98 s
  phone: 566, // the real app capture slot
  vo5: 576, // "One step at a time. With patience." 2.81 s
  vo6: 690, // "Stuck? Show it to BoB. Tell BoB. And it finds the fix." 4.91 s
  close: 850,
  vo7: 866, // "With BoB, no more walls of text. Just follow the circles." 3.85 s
  end: 1050,
};
