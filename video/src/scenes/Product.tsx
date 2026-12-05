import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { T } from '../theme';
import { Phone } from '../parts/Phone';
import { Words, fade } from '../parts/Words';

// 550-830: the phone with the REAL app capture on the right; the film's voice on the left.
export const Product: React.FC<{ capture?: string }> = ({ capture }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame: f, fps, config: { damping: 200 }, durationInFrames: 28 });
  const leave = interpolate(f, [270, 280], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const drift = interpolate(f, [0, 280], [0, -18]); // a slow push, Apple-style
  return (
    <AbsoluteFill style={{ background: T.bg, opacity: leave }}>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 40% 60% at 68% 50%, #1c2026 0%, transparent 70%)' }} />
      <div style={{ position: 'absolute', left: 1110, top: 95 + drift, opacity: enter, transform: `translateY(${interpolate(enter, [0, 1], [90, 0])}px)` }}>
        <Phone capture={capture} />
      </div>
      <div style={{ position: 'absolute', left: 150, top: 330, width: 900 }}>
        <div style={{ position: 'absolute', opacity: fade(f, 0, 112, 6) }}>
          <Words text="One step at a time." at={10} size={88} />
          <Words text="With patience." at={61} size={88} color={T.yellow} />
        </div>
        <div style={{ position: 'absolute', opacity: fade(f, 112, 282, 6) }}>
          <Words text="Stuck?" at={118} size={100} />
          <div style={{ height: 20 }} />
          <Words text="Show it to BoB." at={146} size={80} color={T.muted} />
          <Words text="Tell BoB." at={181} size={80} color={T.muted} />
          <Words text="And it finds the fix!" at={210} size={80} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
