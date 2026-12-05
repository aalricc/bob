import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { T } from '../theme';
import { FlashCut } from '../motion/FlashCut';
import { Wordmark } from '../parts/Wordmark';
import { Words } from '../parts/Words';

// 195-390: out of the silence, the wordmark; its ring lights yellow on "BoB"; then the promise.
export const Reveal: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const lift = spring({ frame: f - 58, fps, config: { damping: 200 }, durationInFrames: 30 });
  const out = interpolate(f, [182, 195], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ background: T.bg, opacity: out }}>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 50% 45% at 50% 42%, #1c2026 0%, transparent 70%)' }} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', transform: `translateY(${interpolate(lift, [0, 1], [0, -150])}px) scale(${interpolate(lift, [0, 1], [1, 0.72])})` }}>
        <Wordmark size={230} at={3} ringAt={30} />
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 610, textAlign: 'center' }}>
        <Words text="It sees your device," at={62} size={64} weight={500} color={T.muted} style={{ display: 'flex', justifyContent: 'center' }} />
        <Words text="and shows you exactly what to press." at={100} size={64} weight={600} style={{ display: 'flex', justifyContent: 'center', marginTop: 14 }} />
      </div>
      <FlashCut duration={12} peak={0.28} centre="rgba(245,246,248,0.9)" falloff="rgba(245,246,248,0.3)" />
    </AbsoluteFill>
  );
};
