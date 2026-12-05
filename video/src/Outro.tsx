import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { T } from './theme';
import { Words, fade } from './parts/Words';
import { Wordmark } from './parts/Wordmark';

// The last 30 s, silent (voiced over live): Gemini per task, Google Cloud, engineering, what we learnt, end card.
// Every model and level is verbatim from backend/config/models.js.
const ROUTES: [string, string, string][] = [
  ['Names your device from the photo', 'gemini-4-hydrogen', 'low'],
  ['Finds the official manual', 'gemini-4-neon + Google Search + URL context', 'low'],
  ['Reads the manual in a Python REPL (RLM)', 'gemini-4-hydrogen', 'medium'],
  ['Draws your exact device', 'Nano Banana (gemini-nano-banana-2.1)', '—'],
  ['Finds every button on the drawing', 'gemini-4-hydrogen', 'medium'],
  ['Rescues you when you are stuck', 'gemini-4-neon', 'high'],
  ['Hears you · speaks to you', 'gemini-4-hydrogen · gemini-3.8-flash-tts', 'low'],
];

const Row: React.FC<{ at: number; children: React.ReactNode }> = ({ at, children }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: f - at, fps, config: { damping: 200 }, durationInFrames: 16 });
  return <div style={{ opacity: p, transform: `translateY(${interpolate(p, [0, 1], [16, 0])}px)` }}>{children}</div>;
};

const Title: React.FC<{ text: string; at: number }> = ({ text, at }) => (
  <Words text={text} at={at} size={68} style={{ marginBottom: 44 }} />
);

const List: React.FC<{ items: string[]; at: number; step?: number }> = ({ items, at, step = 14 }) => (
  <>
    {items.map((t, i) => (
      <Row key={i} at={at + i * step}>
        <div style={{ display: 'flex', gap: 24, alignItems: 'baseline', fontFamily: T.font, fontSize: 40, color: T.text, marginBottom: 26 }}>
          <span style={{ color: T.yellow, fontWeight: 700 }}>{i + 1}</span><span>{t}</span>
        </div>
      </Row>
    ))}
  </>
);

export const Outro: React.FC = () => {
  const f = useCurrentFrame();
  const box = { position: 'absolute' as const, left: 150, top: 130, width: 1620 };
  return (
    <AbsoluteFill style={{ background: T.bg, fontFamily: T.font }}>
      {/* 1. Gemini, task by task */}
      <div style={{ ...box, opacity: fade(f, 0, 210, 8) }}>
        <Title text="A different Gemini for every job." at={4} />
        {ROUTES.map(([task, model, level], i) => (
          <Row key={i} at={20 + i * 10}>
            <div style={{ display: 'grid', gridTemplateColumns: '760px 1fr 140px', gap: 30, padding: '16px 0', borderTop: `1px solid ${T.line}`, fontSize: 32, color: T.text }}>
              <span>{task}</span>
              <span style={{ color: T.muted, fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 27 }}>{model}</span>
              <span style={{ color: level === 'high' ? T.yellow : T.text, fontWeight: 600, textAlign: 'right' }}>{level === '—' ? '' : `${level}`}</span>
            </div>
          </Row>
        ))}
        <Row at={110}><div style={{ marginTop: 20, fontSize: 28, color: T.muted }}>Thinking level, right column: fast and cheap to look, think hard only when you are stuck.</div></Row>
      </div>
      {/* 2. Google Cloud */}
      <div style={{ ...box, opacity: fade(f, 210, 420, 8) }}>
        <Title text="Live on Google Cloud." at={214} />
        <List at={234} items={[
          'Cloud Run serves the app, deployed from main by Cloud Build',
          'Cloud Storage keeps each manual and drawing: made once, reused by everyone',
          'Secret Manager holds the Gemini key; built with AI Studio and Antigravity',
        ]} />
        <Row at={290}><div style={{ marginTop: 30, fontSize: 40, color: T.yellow, fontFamily: 'ui-monospace, Menlo, monospace' }}>bob-fcowmjn7ka-as.a.run.app</div></Row>
      </div>
      {/* 3. Engineering */}
      <div style={{ ...box, opacity: fade(f, 420, 630, 8) }}>
        <Title text="Built to be right, not just fast." at={424} />
        <List at={444} items={[
          'Reads the real manual: the model writes code to slice it, not guess',
          'Every step is checked against the manual before you see it',
          '76 unit tests + an end-to-end test of the whole flow',
          'Node 22, zero runtime dependencies',
        ]} />
      </div>
      {/* 4. What we learnt */}
      <div style={{ ...box, opacity: fade(f, 630, 810, 8) }}>
        <Title text="What we learnt." at={634} />
        <List at={654} step={18} items={[
          'Showing beats telling: one circle beats a paragraph',
          'Match the model to the task: small and fast to look, deep only when stuck',
          'Cache the expensive parts: each device is read and drawn once',
        ]} />
      </div>
      {/* end card */}
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', opacity: fade(f, 812, 912, 8) }}>
        <Wordmark size={170} at={814} ringAt={10} />
        <div style={{ height: 50 }} />
        <Words text="Can we fix it? BoB can." at={830} size={64} weight={500} color={T.muted} style={{ display: 'flex', justifyContent: 'center' }} />
        <div style={{ marginTop: 40, fontSize: 30, color: T.muted, opacity: interpolate(f, [850, 865], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) }}>Built with Google Gemini · bob-fcowmjn7ka-as.a.run.app</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
