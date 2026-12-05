import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { T } from '../theme';

/** A line that lands word by word on the frame clock: each word rises 18px and fades in, `stagger` frames apart. */
export const Words: React.FC<{ text: string; at: number; stagger?: number; size?: number; weight?: number; color?: string; style?: React.CSSProperties }> = ({
  text, at, stagger = 3, size = 72, weight = 600, color = T.text, style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div style={{ fontFamily: T.font, fontSize: size, fontWeight: weight, color, letterSpacing: -size * 0.02, lineHeight: 1.08, ...style }}>
      {text.split(' ').map((w, i) => {
        const p = spring({ frame: frame - at - i * stagger, fps, config: { damping: 200 }, durationInFrames: 18 });
        return (
          <span key={i} style={{ display: 'inline-block', marginRight: size * 0.26, opacity: p, transform: `translateY(${interpolate(p, [0, 1], [18, 0])}px)` }}>
            {w}
          </span>
        );
      })}
    </div>
  );
};

/** Fade a block in at `at` and out at `out` (frames, relative to the current sequence). */
export const fade = (frame: number, at: number, out: number, len = 10) =>
  Math.min(
    interpolate(frame, [at, at + len], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
    interpolate(frame, [out - len, out], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
  );
