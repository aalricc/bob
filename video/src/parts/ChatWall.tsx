import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { T } from '../theme';

// A generic, unbranded chat window: one short question, then an answer that streams into a wall of text.
const ANSWER = [
  'There are several possible reasons this could be happening. First, make sure the device is powered on and properly connected.',
  'Next, check the settings menu. Depending on your model, the option may be under System, Advanced, or Configuration.',
  'If that does not work, try a reset. Note that a reset may restore default settings, so you may want to back up first.',
  'You can also consult the user manual for your specific model, as menus and button names can vary between versions.',
  'If the problem persists, check for a firmware update, verify the cables, and make sure no other process is interfering.',
  'Alternatively, contact the manufacturer\'s support team, who may be able to provide model-specific troubleshooting steps.',
].join(' ');

export const ChatWall: React.FC<{ at: number }> = ({ at }) => {
  const f = useCurrentFrame() - at;
  const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
  // Streams slowly, then faster and faster: it never ends.
  const chars = Math.floor(interpolate(f, [22, 70, 170], [0, 220, ANSWER.length], clamp));
  const scroll = interpolate(f, [65, 175], [0, -330], clamp);
  return (
    <div style={{ width: 760, height: 820, borderRadius: 32, background: T.card, border: `1px solid ${T.line}`, overflow: 'hidden', position: 'relative', fontFamily: T.font }}>
      <div style={{ padding: 40, transform: `translateY(${scroll}px)` }}>
        <div style={{ marginLeft: 'auto', width: 'fit-content', padding: '18px 26px', borderRadius: 24, background: '#2f343c', color: T.text, fontSize: 32, opacity: interpolate(f, [4, 12], [0, 1], clamp) }}>
          How do I fix this?
        </div>
        <div style={{ marginTop: 34, color: '#c9cdd4', fontSize: 31, lineHeight: 1.5 }}>{ANSWER.slice(0, chars)}</div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 200, background: `linear-gradient(transparent, ${T.card})` }} />
    </div>
  );
};
