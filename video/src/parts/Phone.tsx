import React from 'react';
import { OffthreadVideo, staticFile } from 'remotion';
import { T } from '../theme';

export const PHONE = { w: 420, h: 890, screenW: 400, screenH: 860 };

/**
 * The phone that holds the REAL app capture (400x860, the app's own test viewport). Until that capture exists it shows
 * a plainly labelled empty slot: the product's screens are never mocked here.
 */
export const Phone: React.FC<{ capture?: string; startFrom?: number }> = ({ capture, startFrom = 0 }) => (
  <div style={{ width: PHONE.w, height: PHONE.h, borderRadius: 64, background: '#05060a', padding: 10, boxShadow: '0 40px 120px rgba(0,0,0,.65), 0 0 0 2px #2a2e36 inset' }}>
    <div style={{ width: PHONE.screenW, height: PHONE.screenH, borderRadius: 54, overflow: 'hidden', background: T.bg, position: 'relative' }}>
      {capture ? (
        <OffthreadVideo src={staticFile(capture)} startFrom={startFrom} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        <div style={{ position: 'absolute', inset: 24, border: `2px dashed ${T.line}`, borderRadius: 36, display: 'grid', placeItems: 'center', textAlign: 'center', fontFamily: T.font, color: T.muted, fontSize: 24, lineHeight: 1.4, padding: 24 }}>
          REAL APP CAPTURE<br />recorded when the app is final
        </div>
      )}
    </div>
  </div>
);
