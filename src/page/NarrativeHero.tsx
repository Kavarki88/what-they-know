import React, { useState } from 'react';
import { Share2, Check } from 'lucide-react';
import type { NarrativeSegment, SpanCategory } from '../modules/exports/narrative';

// The semantic system — the only saturated color in the product, one hue per
// meaning. Refined from the old candy tones (see index.html tokens).
const SPAN_COLOR: Record<SpanCategory, string> = {
  intent: '#E6A85C',   // amber — what you're doing
  identity: '#83BE97', // green — who you are
  exposure: '#E08A80', // red — what leaked
  privacy: '#72ADD6',  // blue — the reassurance
};

interface NarrativeHeroProps {
  segments: NarrativeSegment[];
  onSpanClick: (target: string) => void;
}

// The signature element (frontend-design: spend the boldness in one place).
// It's an essay about the reader, so it's set like a magazine opening: a mono
// forensic label, then a large serif paragraph at a real reading measure, with
// the colored spans as considered typographic accents — not highlighter marks.
export const NarrativeHero: React.FC<NarrativeHeroProps> = ({ segments, onSpanClick }) => {
  const [copied, setCopied] = useState(false);
  const plainText = segments.map(s => (typeof s === 'string' ? s : s.text)).join('');

  const handleShare = () => {
    navigator.clipboard.writeText(`${plainText}\n\n— figured out entirely in my own browser from my own data, nothing uploaded. (Not Listening · notlistening.app)`);
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  return (
    <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '12px', padding: '2.25rem 2.4rem', marginBottom: '2.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '1rem', marginBottom: '1.25rem' }}>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.14em' }}>
          Here’s what your data says about you
        </div>
        <button
          onClick={handleShare}
          className="btn btn-outline"
          style={{ fontSize: '0.72rem', fontWeight: 600, padding: '0.3rem 0.65rem', display: 'flex', alignItems: 'center', gap: '0.35rem', whiteSpace: 'nowrap', color: copied ? 'var(--identity)' : 'var(--text-muted)', borderColor: copied ? 'var(--identity)' : 'var(--border-strong)' }}
        >
          {copied ? <Check size={12} /> : <Share2 size={12} />}
          {copied ? 'Copied' : 'Copy this'}
        </button>
      </div>

      <p
        style={{
          fontFamily: 'var(--font-display)',
          fontOpticalSizing: 'auto' as React.CSSProperties['fontOpticalSizing'],
          fontSize: 'clamp(1.35rem, 1.05rem + 1.3vw, 1.75rem)',
          lineHeight: 1.5,
          fontWeight: 420,
          color: 'var(--text)',
          margin: 0,
          maxWidth: '40rem',            // ~60–68ch reading measure
          letterSpacing: '-0.005em',
          textWrap: 'pretty' as React.CSSProperties['textWrap'],
        }}
      >
        {segments.map((s, i) => {
          if (typeof s === 'string') return <React.Fragment key={i}>{s}</React.Fragment>;
          const color = SPAN_COLOR[s.category];
          // A styled <span> (not a <button>) keeps this inline, so punctuation
          // hugs the last word instead of orphaning onto the next line.
          return (
            <span
              key={i}
              role="button"
              tabIndex={0}
              onClick={() => onSpanClick(s.target)}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSpanClick(s.target); } }}
              title="See the receipts"
              style={{
                fontWeight: 560,
                color,
                cursor: 'pointer',
                textDecoration: 'underline',
                textDecorationColor: `${color}66`,
                textDecorationThickness: '1px',
                textUnderlineOffset: '4px',
              }}
            >
              {s.text}
            </span>
          );
        })}
      </p>

      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--text-faint)', marginTop: '1.5rem', letterSpacing: '0.01em' }}>
        Tap any highlighted phrase to see the exact searches behind it.
      </div>
    </div>
  );
};
