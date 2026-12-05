import React from 'react';
import { T } from '../theme';

// Original, unbranded device silhouettes for the opening cuts. `blink` is 0..1 on the frame clock.
const shell = { fill: '#1a1d22', stroke: '#3a3f48', strokeWidth: 3 } as const;

export const Washer: React.FC<{ blink: number }> = ({ blink }) => (
  <svg viewBox="0 0 640 760" width={640} height={760}>
    <rect x="20" y="20" width="600" height="720" rx="40" {...shell} />
    <rect x="20" y="20" width="600" height="150" rx="40" fill="#22262c" />
    <circle cx="120" cy="95" r="44" fill="#2f343c" stroke="#4a505b" strokeWidth="3" />
    <line x1="120" y1="95" x2="150" y2="68" stroke={T.text} strokeWidth="5" strokeLinecap="round" />
    <rect x="250" y="62" width="190" height="66" rx="10" fill="#07080a" stroke="#2a2e36" />
    <text x="345" y="110" textAnchor="middle" fontFamily="ui-monospace, Menlo, monospace" fontSize="46" fill="#ff3b4a" opacity={0.25 + 0.75 * blink}>E4</text>
    {[0, 1, 2].map((i) => <rect key={i} x={470 + i * 44} y="80" width="30" height="30" rx="8" fill="#2f343c" />)}
    <circle cx="320" cy="460" r="210" fill="#101216" stroke="#4a505b" strokeWidth="10" />
    <circle cx="320" cy="460" r="160" fill="#0b0d10" stroke="#2a2e36" strokeWidth="4" />
  </svg>
);

export const Router: React.FC<{ blink: number }> = ({ blink }) => (
  <svg viewBox="0 0 760 520" width={760} height={520}>
    {[150, 380, 610].map((x, i) => <rect key={i} x={x - 9} y="20" width="18" height="230" rx="9" fill="#2a2e36" />)}
    <rect x="40" y="230" width="680" height="250" rx="44" {...shell} />
    {[0, 1, 2, 3, 4].map((i) => (
      <circle key={i} cx={210 + i * 85} cy="355" r="13" fill={i === 2 ? '#ff3b4a' : '#3a3f48'} opacity={i === 2 ? 0.2 + 0.8 * blink : 1} />
    ))}
  </svg>
);

export const Coffee: React.FC<{ blink: number }> = ({ blink }) => (
  <svg viewBox="0 0 560 760" width={560} height={760}>
    <rect x="40" y="20" width="480" height="720" rx="40" {...shell} />
    <rect x="40" y="20" width="480" height="200" rx="40" fill="#22262c" />
    {[0, 1, 2].map((i) => <circle key={i} cx={150 + i * 130} cy="120" r="34" fill="#2f343c" stroke={i === 1 ? T.yellow : '#4a505b'} strokeOpacity={i === 1 ? 0.2 + 0.8 * blink : 1} strokeWidth="5" />)}
    <rect x="170" y="250" width="220" height="60" rx="14" fill="#2f343c" />
    <rect x="255" y="310" width="50" height="70" rx="8" fill="#2f343c" />
    <rect x="80" y="600" width="400" height="40" rx="10" fill="#2a2e36" />
    <rect x="215" y="470" width="130" height="130" rx="16" fill="#e9eaed" opacity="0.9" />
  </svg>
);
