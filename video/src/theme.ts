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

// Every cue in frames. Voice starts are measured from the trimmed BoB-voice clips (public/vo/t*.wav).
export const CUE = {
  vo1: 12, // "Have you ever pressed every button, and it still didn't do what you wanted?" 5.00 s
  problemCut: 100, // quick cuts start
  black: 180, // hard cut to silence
  reveal: 195, // BoB
  vo2: 198, // "Introducing BoB. It sees your device, and shows you exactly what to press." 6.40 s
  snap: 390, // phone + "Snap it. Ask it." (on-screen only)
  vo4: 444, // "BoB draws it, and circles every press, in order." 4.76 s
  steps: 590,
  vo5: 594, // "Done? Next step. Stuck? Just say so." 4.22 s
  close: 740,
  vo6: 744, // "With BoB, you no longer need the manual. Just press what's circled." 4.98 s
  end: 900,
};
