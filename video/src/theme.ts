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

// Every cue in frames. Voice starts and word landings are measured (silencedetect) from the trimmed clips in public/vo.
export const CUE = {
  vo1: 10, // "Have you ever asked a chatbot how to fix something, and it gave you a wall of text?" 6.17 s
  chat: 56, // device cuts end, the chat window takes over
  ask: 206, // black card "Can you fix it?"
  vo2: 210, // 1.42 s
  can: 270, // "BoB can." wordmark slam
  vo3: 274, // 1.02 s
  sees: 335, // device + where / what / when
  vo4: 340, // "BoB sees your device, and shows you where, what, and when to press." 5.57 s
  phone: 520, // the real app capture slot; "One step at a time, with patience." is on screen only
  vo6: 585, // "Stuck? Show BoB, tell BoB, and it finds the fix." 4.65 s
  close: 728,
  vo7: 736, // "With BoB, no more walls of text. Just follow the circles." 4.52 s
  end: 900,
};
