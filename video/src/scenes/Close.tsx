import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { T } from '../theme';
import { Wordmark } from '../parts/Wordmark';
import { Words } from '../parts/Words';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

// 840-1050: the promise, with the one yellow ring drawn around "circles" - the thing BoB does.
export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const word = spring({ frame: f - 121, fps, config: { damping: 200 }, durationInFrames: 18 }); // lands with "circles"
  const draw = interpolate(f, [126, 146], [1, 0], clamp); // dash offset share still to draw
  const tail = interpolate(f, [200, 210], [1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: T.bg, opacity: tail }}>
      <AbsoluteFill style={{ alignItems: 'center', top: 190, height: 200 }}>
        <Wordmark size={130} at={0} ringAt={8} />
      </AbsoluteFill>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 470, textAlign: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <Words text="With BoB," at={12} size={66} weight={500} color={T.muted} />
          <Words text="no more walls of text." at={30} size={66} weight={500} color={T.muted} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'baseline', marginTop: 22 }}>
          <Words text="Just follow the" at={101} size={84} />
          {/* the ring is drawn around the word itself, so it always fits it */}
          <span style={{ position: 'relative', display: 'inline-block', marginLeft: 18, fontFamily: T.font, fontSize: 84, fontWeight: 600, letterSpacing: -1.7, color: T.text, lineHeight: 1.08, opacity: word, transform: `translateY(${interpolate(word, [0, 1], [18, 0])}px)` }}>
            circles.
            {/* viewBox about the word's own shape (~3:1), so the ring is near-uniform and its draw-on dash works */}
            <svg viewBox="0 0 315 100" preserveAspectRatio="none" style={{ position: 'absolute', left: '-12%', top: '-22%', width: '124%', height: '144%', overflow: 'visible' }}>
              <ellipse cx={157} cy={50} rx={150} ry={46} fill="none" stroke={T.yellow} strokeWidth={6} strokeLinecap="round"
                pathLength={1} strokeDasharray={1} strokeDashoffset={draw} transform="rotate(-3 157 50)" opacity={f > 126 ? 1 : 0} />
            </svg>
          </span>
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 110, textAlign: 'center', fontFamily: T.font, fontSize: 28, color: T.muted, opacity: interpolate(f, [150, 166], [0, 1], clamp) }}>
        Built with Google Gemini
      </div>
    </AbsoluteFill>
  );
};
