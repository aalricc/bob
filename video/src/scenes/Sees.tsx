import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { T } from '../theme';
import { Calculator, H, W, keyCentre } from '../parts/Calculator';
import { Words, fade } from '../parts/Words';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
// An illustration of the idea (not the app's screen): the presses, ringed and numbered in order.
const PRESSES = [
  { key: 6, label: 'MODE', ring: 80, num: 138 }, // "where"
  { key: 17, label: '2nd', ring: 146, num: 146 }, // "when": 2 and 3 follow in order
  { key: 33, label: 'ENTER', ring: 154, num: 154 },
];
const WHAT = 105; // "what": the instruction chip

// 350-566: "BoB sees your device, and shows you where, what, and when to press."
export const Sees: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = interpolate(f, [0, 18], [0, 1], clamp);
  const scan = interpolate(f, [14, 62], [0, H], clamp);
  const chip = spring({ frame: f - WHAT, fps, config: { damping: 200 }, durationInFrames: 14 });
  const [ax, ay] = keyCentre(PRESSES[0].key);
  return (
    <AbsoluteFill style={{ background: T.bg, opacity: interpolate(f, [206, 216], [1, 0], clamp) }}>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 35% 60% at 70% 50%, #1c2026 0%, transparent 70%)' }} />
      <div style={{ position: 'absolute', left: 1130, top: 50, width: W, height: H, transform: `scale(0.86) translateY(${interpolate(enter, [0, 1], [40, 0])}px)`, transformOrigin: 'top left', opacity: enter }}>
        <Calculator />
        <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
          {/* BoB looking: one scan line down the device */}
          <rect x={0} y={scan} width={W} height={4} fill={T.yellow} opacity={f < 62 ? 0.7 : 0} />
          {PRESSES.map((p) => { const [x, y] = keyCentre(p.key); return <text key={p.key} x={x} y={y + 7} textAnchor="middle" fontFamily={T.font} fontSize={19} fill={T.muted}>{p.label}</text>; })}
          {PRESSES.map((p, n) => {
            const [x, y] = keyCentre(p.key);
            const draw = interpolate(f, [p.ring, p.ring + 12], [1, 0], clamp);
            const num = spring({ frame: f - p.num, fps, config: { damping: 12, mass: 0.6 }, durationInFrames: 16 });
            return (
              <g key={p.key} opacity={f >= p.ring ? 1 : 0}>
                <circle cx={x} cy={y} r={54} fill="none" stroke={T.yellow} strokeWidth={6} pathLength={1} strokeDasharray={1} strokeDashoffset={draw} transform={`rotate(-90 ${x} ${y})`} />
                <g transform={`translate(${x + 44} ${y - 44}) scale(${num})`}>
                  <circle r={22} fill={T.yellow} />
                  <text y={9} textAnchor="middle" fontFamily={T.font} fontSize={26} fontWeight={700} fill={T.bg}>{n + 1}</text>
                </g>
              </g>
            );
          })}
          <g transform={`translate(${ax - 30} ${ay - 150})`} opacity={chip}>
            <rect width={230} height={64} rx={32} fill={T.text} />
            <text x={115} y={42} textAnchor="middle" fontFamily={T.font} fontSize={28} fontWeight={600} fill={T.bg}>Press MODE</text>
          </g>
        </svg>
      </div>
      <div style={{ position: 'absolute', left: 150, top: 290, width: 900 }}>
        <div style={{ opacity: fade(f, 0, 216, 6) }}><Words text="BoB sees your device," at={12} size={64} weight={500} color={T.muted} /></div>
        <div style={{ height: 40 }} />
        <Words text="Where." at={80} size={150} />
        <Words text="What." at={WHAT} size={150} />
        <Words text="When." at={138} size={150} color={T.yellow} />
      </div>
    </AbsoluteFill>
  );
};
