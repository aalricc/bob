import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { T } from '../theme';

// The app's wordmark (phone/ds.css .wordmark + .ring): "B", a small ring, "B", weight 400, wide tracking.
// Scaled from the 30px header; `ringAt` lights the ring yellow, the one accent.
export const Wordmark: React.FC<{ size?: number; at?: number; ringAt?: number }> = ({ size = 220, at = 0, ringAt = 30 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const k = size / 30;
  const letter = (d: number) => {
    const p = spring({ frame: frame - at - d, fps, config: { damping: 200 }, durationInFrames: 22 });
    return { opacity: p, transform: `translateY(${interpolate(p, [0, 1], [size * 0.12, 0])}px)`, display: 'inline-block' };
  };
  const ring = spring({ frame: frame - at - 10, fps, config: { damping: 14, mass: 0.6 }, durationInFrames: 30 });
  const lit = interpolate(frame - at, [ringAt, ringAt + 12], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const r = 9 * k;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4 * k, fontFamily: T.font, fontSize: size, fontWeight: 400, letterSpacing: 2 * k, color: T.text, lineHeight: 1 }}>
      <span style={letter(0)}>B</span>
      <span style={{ width: r, height: r, marginTop: 6 * k, borderRadius: '50%', border: `${2.2 * k}px solid ${lit ? T.yellow : T.text}`, opacity: ring, transform: `scale(${ring})`, boxShadow: lit ? `0 0 ${40 * lit}px ${10 * lit}px rgba(245,197,24,${0.45 * lit})` : 'none' }} />
      <span style={letter(6)}>B</span>
    </div>
  );
};
