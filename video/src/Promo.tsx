import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';
import { CUE, T } from './theme';
import { Problem } from './scenes/Problem';
import { Reveal } from './scenes/Reveal';
import { Product } from './scenes/Product';
import { Close } from './scenes/Close';

// The 30 s opener. capture: the real app recording (public/<file>), added when the app is final.
export const Promo: React.FC<{ capture?: string }> = ({ capture }) => (
  <AbsoluteFill style={{ background: T.bg }}>
    <Sequence durationInFrames={CUE.black}><Problem /></Sequence>
    {/* CUE.black..CUE.reveal: a beat of silence on black */}
    <Sequence from={CUE.reveal} durationInFrames={CUE.snap - CUE.reveal}><Reveal /></Sequence>
    <Sequence from={CUE.snap} durationInFrames={CUE.close - CUE.snap}><Product capture={capture} /></Sequence>
    <Sequence from={CUE.close} durationInFrames={CUE.end - CUE.close}><Close /></Sequence>
    {(['vo1', 'vo2', 'vo4', 'vo5', 'vo6'] as const).map((k) => (
      <Sequence key={k} from={CUE[k]}><Audio src={staticFile(`vo/t${k.slice(2)}.wav`)} /></Sequence>
    ))}
  </AbsoluteFill>
);
