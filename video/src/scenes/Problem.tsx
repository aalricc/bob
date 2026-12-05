import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { CUE, T } from '../theme';
import { Calculator } from '../parts/Calculator';
import { Coffee, Router, Washer } from '../parts/Devices';
import { ChatWall } from '../parts/ChatWall';
import { Words, fade } from '../parts/Words';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const CUT = 14; // four hard device cuts, 14 frames each, before the chat window

// 0-246: devices in trouble (hard cuts), then the chatbot answer that turns into a wall of text.
export const Problem: React.FC = () => {
  const f = useCurrentFrame();
  const blink = f % 10 < 5 ? 1 : 0;
  const cut = Math.floor(f / CUT);
  const push = 1 + 0.04 * ((f % CUT) / CUT); // each cut pushes in a little
  const error = <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 52, color: T.text, opacity: 0.35 + 0.65 * blink }}>ERROR</div>;
  const device = [
    <div style={{ transform: 'scale(0.8)' }}><Calculator screen={error} /></div>,
    <Washer blink={blink} />,
    <Router blink={blink} />,
    <Coffee blink={blink} />,
  ][cut];
  const chatIn = interpolate(f, [CUE.chat, CUE.chat + 12], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ background: T.bg }}>
      {device && (
        <div style={{ position: 'absolute', left: 960, top: 0, width: 960, height: 1080, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `scale(${push})` }}>{device}</div>
      )}
      {f >= CUE.chat && (
        <div style={{ position: 'absolute', left: 1050, top: 130, opacity: chatIn, transform: `translateY(${interpolate(chatIn, [0, 1], [40, 0])}px)` }}>
          <ChatWall at={CUE.chat} />
        </div>
      )}
      <div style={{ position: 'absolute', left: 150, top: 380, width: 860, opacity: fade(f, 0, 128, 6) }}>
        <Words text="Have you ever asked" at={10} size={80} />
        <Words text="a chatbot" at={30} size={80} />
        <Words text="how to fix something?" at={81} size={80} color={T.muted} />
      </div>
      <div style={{ position: 'absolute', left: 150, top: 380, width: 860, opacity: fade(f, 128, 248, 4) }}>
        <Words text="...and it gave you" at={130} size={80} />
        <Words text="a wall of text?" at={148} size={80} />
      </div>
    </AbsoluteFill>
  );
};
