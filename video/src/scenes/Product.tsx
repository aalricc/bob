import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { T } from '../theme';
import { Phone } from '../parts/Phone';
import { Words, fade } from '../parts/Words';

// 390-740: the phone with the REAL app capture on the right; the film's voice on the left.
export const Product: React.FC<{ capture?: string }> = ({ capture }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame: f, fps, config: { damping: 200 }, durationInFrames: 28 });
  const leave = interpolate(f, [336, 350], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const drift = interpolate(f, [0, 350], [0, -18]); // a slow push, Apple-style
  return (
    <AbsoluteFill style={{ background: T.bg }}>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 40% 60% at 68% 50%, #1c2026 0%, transparent 70%)' }} />
      <div style={{ position: 'absolute', left: 1110, top: 95 + drift, opacity: enter * leave, transform: `translateY(${interpolate(enter, [0, 1], [90, 0])}px)` }}>
        <Phone capture={capture} />
      </div>
      <div style={{ position: 'absolute', left: 160, top: 420, width: 880 }}>
        <div style={{ position: 'absolute', opacity: fade(f, 0, 52, 6) }}>
          <Words text="Snap it." at={2} size={96} />
          <Words text="Ask it." at={22} size={96} />
        </div>
        <div style={{ position: 'absolute', opacity: fade(f, 54, 216, 6) }}>
          <Words text="BoB draws it," at={56} size={80} />
          <Words text="and circles every press," at={96} size={80} />
          <Words text="in order." at={176} size={80} color={T.yellow} />
        </div>
        <div style={{ position: 'absolute', opacity: fade(f, 222, 352, 6) }}>
          <Words text="Done? Next step." at={228} size={88} />
          <div style={{ height: 24 }} />
          <Words text="Stuck? Just say so." at={306} size={88} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
