import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { T } from '../theme';
import { Calculator, glowOrder } from '../parts/Calculator';
import { Words, fade } from '../parts/Words';

const tri = (f: number, at: number, len: number) => Math.max(0, 1 - Math.abs((f - at) / (len / 2)));
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

// 0-180: a calculator emerges from the dark, keys light up one by one (S1); then quick cuts of the struggle (S2).
export const Problem: React.FC = () => {
  const f = useCurrentFrame();
  const cut = f < 100 ? 0 : f < 120 ? 1 : f < 140 ? 2 : f < 160 ? 3 : 4;

  // Camera per cut: [scale, x offset, y offset] around the calculator.
  const cam: Record<number, [number, number, number]> = {
    0: [interpolate(f, [0, 100], [0.9, 1.0]), 0, 0],
    1: [interpolate(f, [100, 120], [2.3, 2.45]), 0, -330],
    2: [interpolate(f, [120, 140], [2.0, 2.1]), 0, 300],
    4: [interpolate(f, [160, 180], [1.05, 1.0]), 0, 0],
  };
  const [sc, dx, dy] = cam[cut] ?? [1, 0, 0];
  const glow = (i: number) => {
    if (cut === 0) { const n = glowOrder.indexOf(i); return n < 26 ? tri(f, 22 + n * 2.8, 16) : 0; }
    if (cut === 4) return interpolate(f, [160, 166, 176], [0, 0.7, 0], clamp);
    return 0;
  };
  const pressed = (i: number) => (cut === 1 ? Math.max(...[0, 1, 2, 3].map((k) => (glowOrder[k + 40] === i ? tri(f, 103 + k * 4, 6) : 0))) : 0);
  const screen = cut === 2 ? (
    <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 44, color: T.text, opacity: f % 6 < 3 ? 1 : 0.35 }}>ERROR</div>
  ) : null;

  return (
    <AbsoluteFill style={{ background: T.bg }}>
      {/* the calculator, lit from above */}
      {cut !== 3 && (
        <AbsoluteFill style={{ opacity: cut === 0 ? interpolate(f, [0, 40], [0, 1], clamp) : cut === 4 ? 0.55 : 1 }}>
          <div style={{ position: 'absolute', left: 1010 + dx, top: 20 + dy, transform: `scale(${sc})`, transformOrigin: '260px 520px' }}>
            <Calculator glow={glow} pressed={pressed} screen={screen} />
          </div>
          <AbsoluteFill style={{ background: 'radial-gradient(ellipse 60% 70% at 66% 30%, transparent 30%, rgba(11,13,16,.85) 80%)' }} />
        </AbsoluteFill>
      )}
      {/* the manual, flicking past */}
      {cut === 3 && (
        <AbsoluteFill style={{ perspective: 1400 }}>
          {Array.from({ length: 10 }, (_, i) => {
            const turn = interpolate(f, [140 + i * 2, 146 + i * 2], [0, -160], clamp);
            return (
              <div key={i} style={{ position: 'absolute', left: 1440, top: 170, width: 440, height: 740, transformOrigin: 'left center', transform: `rotateY(${turn}deg)`, background: '#e9eaed', borderRadius: 6, boxShadow: '0 10px 40px rgba(0,0,0,.5)', padding: 56, zIndex: 20 - i }}>
                {Array.from({ length: 16 }, (_, l) => <div key={l} style={{ height: 12, marginBottom: 22, width: `${60 + ((l * 37 + i * 11) % 40)}%`, background: '#b8bcc4', borderRadius: 6 }} />)}
              </div>
            );
          })}
        </AbsoluteFill>
      )}
      {/* left-side copy over a soft shade */}
      <AbsoluteFill style={{ background: 'linear-gradient(90deg, rgba(11,13,16,.92) 0%, rgba(11,13,16,.6) 45%, transparent 65%)' }} />
      <div style={{ position: 'absolute', left: 160, top: 400, width: 900, opacity: fade(f, 0, 100, 6) }}>
        <Words text="Have you ever" at={12} size={84} />
        <Words text="pressed every button," at={34} size={84} />
      </div>
      <div style={{ position: 'absolute', left: 160, top: 400, width: 900, opacity: fade(f, 100, 182, 4) }}>
        <Words text="and it still didn't do" at={100} size={84} />
        <Words text="what you wanted?" at={126} size={84} color={T.text} />
      </div>
    </AbsoluteFill>
  );
};
