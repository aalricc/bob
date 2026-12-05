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
export const CUE = {
  vo1: 10, // "Have you ever asked a chatbot how to fix something? ...and it gave you a wall of text?" 7.41 s
  chat: 56, // device cuts end, the chat window takes over
  ask: 252, // black card "Can you fix it?"
  vo2: 256, // 1.57 s
  can: 310, // "BoB can!" wordmark slam + impact hit
  vo3: 314, // 1.19 s
  sees: 374, // device + where / what / when
  vo4: 380, // "BoB sees your device... and shows you where, what, and when to press!" 5.57 s
  phone: 580, // the real app capture slot
  vo5: 586, // "One step at a time... with patience." 4.01 s
  vo6: 718, // "Stuck? Show it to BoB. Tell BoB. And it finds the fix!" 4.93 s
  close: 870,
  vo7: 874, // "With BoB, no more walls of text. Just follow the circles!" 5.07 s
  end: 1050,
};
