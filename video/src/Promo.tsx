import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';
import { CUE, T } from './theme';
import { Problem } from './scenes/Problem';
import { Ask } from './scenes/Ask';
import { Reveal } from './scenes/Reveal';
import { Sees } from './scenes/Sees';
import { Product } from './scenes/Product';
import { Close } from './scenes/Close';

// The 35 s opener. capture: the real app recording (public/<file>), added when the app is final.
export const Promo: React.FC<{ capture?: string }> = ({ capture }) => (
  <AbsoluteFill style={{ background: T.bg }}>
    <Sequence durationInFrames={CUE.ask - 8}><Problem /></Sequence>
    {/* 8 frames of black, then the question */}
    <Sequence from={CUE.ask} durationInFrames={CUE.can - CUE.ask}><Ask /></Sequence>
    <Sequence from={CUE.can} durationInFrames={CUE.sees - CUE.can}><Reveal /></Sequence>
    <Sequence from={CUE.sees} durationInFrames={CUE.phone - CUE.sees}><Sees /></Sequence>
    <Sequence from={CUE.phone} durationInFrames={CUE.close - CUE.phone}><Product capture={capture} /></Sequence>
    <Sequence from={CUE.close} durationInFrames={CUE.end - CUE.close}><Close /></Sequence>
    {(['vo1', 'vo2', 'vo3', 'vo4', 'vo5', 'vo6', 'vo7'] as const).map((k) => (
      <Sequence key={k} from={CUE[k]}><Audio src={staticFile(`vo/t${k.slice(2)}.wav`)} /></Sequence>
    ))}
  </AbsoluteFill>
);
