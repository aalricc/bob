import React from 'react';
import { T } from '../theme';
import { mulberry32 } from '../motion/rand';

// An original, label-free graphing-calculator silhouette for the problem scenes (no real product's trade dress).
export const COLS = 5, ROWS = 9;
export const W = 520, H = 1040;
export const KEY_W = 74, KEY_H = 44, GAP_X = 18, GAP_Y = 22, KEYS_TOP = 470, KEYS_LEFT = (W - (COLS * KEY_W + (COLS - 1) * GAP_X)) / 2;
/** Centre of key i in the calculator's own coordinates. */
export const keyCentre = (i: number) => [KEYS_LEFT + (i % COLS) * (KEY_W + GAP_X) + KEY_W / 2, KEYS_TOP + Math.floor(i / COLS) * (KEY_H + GAP_Y) + KEY_H / 2];

/** The order keys light up in, seeded so every render agrees. */
export const glowOrder = (() => {
  const r = mulberry32(84);
  const ids = Array.from({ length: COLS * ROWS }, (_, i) => i);
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  return ids;
})();

/** glow(i) → 0..1 for key i; pressed(i) → 0..1 squash; screen: what the display shows. */
export const Calculator: React.FC<{ glow?: (i: number) => number; pressed?: (i: number) => number; screen?: React.ReactNode }> = ({ glow = () => 0, pressed = () => 0, screen }) => (
  <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ overflow: 'visible' }}>
    <defs>
      <linearGradient id="body" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#23272e" />
        <stop offset="1" stopColor="#101216" />
      </linearGradient>
      <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#4a505b" />
        <stop offset="1" stopColor="#15181d" />
      </linearGradient>
      <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9" /></filter>
    </defs>
    <rect x="0" y="0" width={W} height={H} rx="64" fill="url(#body)" stroke="url(#rim)" strokeWidth="3" />
    <rect x="56" y="70" width={W - 112} height="300" rx="20" fill="#0a0c0e" stroke="#2a2e36" strokeWidth="2" />
    <foreignObject x="56" y="70" width={W - 112} height="300">{screen}</foreignObject>
    {Array.from({ length: COLS * ROWS }, (_, i) => {
      const c = i % COLS, r = Math.floor(i / COLS);
      const x = KEYS_LEFT + c * (KEY_W + GAP_X), y = KEYS_TOP + r * (KEY_H + GAP_Y);
      const g = glow(i), p = pressed(i);
      const sc = 1 - 0.08 * p;
      return (
        <g key={i} transform={`translate(${x + KEY_W / 2} ${y + KEY_H / 2}) scale(${sc}) translate(${-KEY_W / 2} ${-KEY_H / 2})`}>
          {g > 0 && <rect x="-6" y="-6" width={KEY_W + 12} height={KEY_H + 12} rx="16" fill={T.yellow} opacity={0.55 * g} filter="url(#glow)" />}
          <rect width={KEY_W} height={KEY_H} rx="12" fill={r < 2 ? '#2f343c' : '#1c2026'} stroke={g > 0 ? T.yellow : '#3a3f48'} strokeOpacity={g > 0 ? g : 1} strokeWidth="2" />
        </g>
      );
    })}
  </svg>
);
