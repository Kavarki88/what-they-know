import React, { useState } from 'react';
import { Share2, Check } from 'lucide-react';
import type { NarrativeSegment, SpanCategory } from '../modules/exports/narrative';

const SPAN_COLOR: Record<SpanCategory, string> = {
  intent: '#fb923c',   // amber — what you're doing
  identity: '#4ade80', // green — who you are
  exposure: '#f87171', // red — what leaked
  privacy: '#38bdf8',  // blue — the reassurance
};

interface NarrativeHeroProps {
  segments: NarrativeSegment[];
  onSpanClick: (target: string) => void;
}

export const NarrativeHero: React.FC<NarrativeHeroProps> = ({ segments, onSpanClick }) => {
  const [copied, setCopied] = useState(false);
  const plainText = segments.map(s => (typeof s === 'string' ? s : s.text)).join('');

  const handleShare = () => {
    navigator.clipboard.writeText(`${plainText}\n\n— figured out entirely in my own browser from my own data, nothing uploaded. (What They Know)`);
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  return (
    <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '14px', padding: '1.6rem 1.75rem', marginBottom: '1.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', marginBottom: '0.75rem' }}>
        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
          Here’s what your data says about you
        </div>
        <button
          onClick={handleShare}
          className="btn"
          style={{ background: copied ? 'var(--success)' : '#1f1f1f', color: copied ? '#0f172a' : '#f8fafc', border: '1px solid var(--border)', fontSize: '0.74rem', fontWeight: 700, padding: '0.35rem 0.7rem', display: 'flex', alignItems: 'center', gap: '0.35rem', whiteSpace: 'nowrap' }}
        >
          {copied ? <Check size={13} /> : <Share2 size={13} />}
          {copied ? 'Copied' : 'Copy this'}
        </button>
      </div>
      <p style={{ fontSize: '1.4rem', lineHeight: 1.55, color: '#f8fafc', fontWeight: 500, margin: 0, textWrap: 'balance' as React.CSSProperties['textWrap'] }}>
        {segments.map((s, i) => {
          if (typeof s === 'string') return <React.Fragment key={i}>{s}</React.Fragment>;
          const color = SPAN_COLOR[s.category];
          // A real <button> is an atomic inline box, which creates a line-break
          // opportunity right after it — that's what orphans the trailing period
          // onto the next line. A styled <span> with button semantics is a
          // normal inline, so punctuation hugs the last word.
          return (
            <span
              key={i}
              role="button"
              tabIndex={0}
              onClick={() => onSpanClick(s.target)}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSpanClick(s.target); } }}
              title="See the receipts"
              style={{
                fontWeight: 700, color, cursor: 'pointer',
                borderBottom: `2px solid ${color}55`,
              }}
            >
              {s.text}
            </span>
          );
        })}
      </p>
      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.9rem' }}>
        Tap any highlighted phrase to see the exact searches behind it.
      </div>
    </div>
  );
};
