import React from 'react';
import { AbsoluteFill, Audio, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { T } from '../theme';
import { FlashCut } from '../motion/FlashCut';
import { Wordmark } from '../parts/Wordmark';

const SLAM = 26; // "Bob" in "Yes! Bob, can!"
const CAN = 36; // "can"

// 262-340: the answer. "Yes," then the wordmark slams in on an impact hit, its ring lights, and "can." lands with the voice.
export const Reveal: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const yes = interpolate(f, [2, 8, SLAM - 2, SLAM], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const slam = spring({ frame: f - SLAM, fps, config: { damping: 12, mass: 0.7 }, durationInFrames: 20 });
  const can = spring({ frame: f - CAN, fps, config: { damping: 200 }, durationInFrames: 14 });
  const out = interpolate(f, [68, 78], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ background: T.bg, opacity: out }}>
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: yes, fontFamily: T.font, fontSize: 120, fontWeight: 600, color: T.text }}>Yes,</AbsoluteFill>
      <Sequence from={SLAM}>
        <AbsoluteFill style={{ background: 'radial-gradient(ellipse 50% 45% at 50% 50%, #1c2026 0%, transparent 70%)' }} />
        <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 60 }}>
          <div style={{ transform: `scale(${interpolate(slam, [0, 1], [1.5, 1])})` }}><Wordmark size={220} at={0} ringAt={6} /></div>
          <div style={{ fontFamily: T.font, fontSize: 220, fontWeight: 600, letterSpacing: -4, color: T.yellow, lineHeight: 1, opacity: can, transform: `translateX(${interpolate(can, [0, 1], [40, 0])}px)` }}>can.</div>
        </AbsoluteFill>
        <Audio src={staticFile('sfx/boom.wav')} volume={0.55} />
        <FlashCut duration={10} peak={0.3} centre="rgba(245,246,248,0.9)" falloff="rgba(245,246,248,0.3)" />
      </Sequence>
    </AbsoluteFill>
  );
};
