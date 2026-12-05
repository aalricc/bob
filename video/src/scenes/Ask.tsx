import React from 'react';
import { AbsoluteFill } from 'remotion';
import { T } from '../theme';
import { Words } from '../parts/Words';

// 206-270: a hard cut to black, one question.
export const Ask: React.FC = () => (
  <AbsoluteFill style={{ background: '#000', alignItems: 'center', justifyContent: 'center' }}>
    <Words text="Can you fix it?" at={4} size={120} stagger={4} />
  </AbsoluteFill>
);
