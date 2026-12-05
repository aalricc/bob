import React from 'react';
import { Composition } from 'remotion';
import { CUE, FPS } from './theme';
import { Promo } from './Promo';
import { Outro } from './Outro';

export const Root: React.FC = () => (
  <>
  <Composition id="Promo" component={Promo} durationInFrames={CUE.end} fps={FPS} width={1920} height={1080} defaultProps={{ capture: undefined as string | undefined }} />
    <Composition id="Outro" component={Outro} durationInFrames={900} fps={FPS} width={1920} height={1080} />
  </>
);
