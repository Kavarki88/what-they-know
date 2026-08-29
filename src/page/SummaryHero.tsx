import React, { useState } from 'react';
import { Share2, Check, Sparkles } from 'lucide-react';

interface SummaryHeroProps {
  archiveCount: number;
  totalIdentifiers: number;
  advertiserCount: number;
  inferredTraitCount: number;
  activeIntentCount: number;
}

export const SummaryHero: React.FC<SummaryHeroProps> = ({
  archiveCount,
  totalIdentifiers,
  advertiserCount,
  inferredTraitCount,
  activeIntentCount,
}) => {
  const [copied, setCopied] = useState(false);

  const parts: string[] = [];
  if (totalIdentifiers > 0) parts.push(`${totalIdentifiers.toLocaleString()} personal identifiers`);
  if (advertiserCount > 0) parts.push(`${advertiserCount.toLocaleString()} contact-list advertisers`);
  if (inferredTraitCount > 0) parts.push(`${inferredTraitCount} inferred traits`);
  if (activeIntentCount > 0) parts.push(`${activeIntentCount} active planning intents`);

  const summaryText =
    `Across your loaded ${archiveCount} data archive${archiveCount > 1 ? 's' : ''}: ` +
    (parts.length > 0 ? parts.join(', ') : 'telemetry data processed') +
    ' — none of which left your browser.';

  const handleCopy = () => {
    navigator.clipboard.writeText(`MY PRIVACY SUMMARY TAKEAWAY:\n\n"${summaryText}"\n\nAudited 100% locally with zero backend egress.`);
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  return (
    <div style={{
      background: 'rgba(114, 173, 214, 0.07)',
      border: '1px solid rgba(114, 173, 214, 0.4)',
      borderRadius: '12px',
      padding: '1.25rem 1.5rem',
      marginBottom: '1.5rem',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: '1rem'
    }}>
      <div style={{ flex: 1, minWidth: '280px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--accent)', fontWeight: 700, fontSize: '0.88rem', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.4rem' }}>
          <Sparkles size={16} />
          <span>Shareable Privacy Takeaway Summary</span>
        </div>
        <p style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--text)', margin: 0, lineHeight: '1.5' }}>
          "{summaryText}"
        </p>
      </div>

      <button
        className="btn"
        onClick={handleCopy}
        style={{
          background: copied ? 'var(--success)' : 'var(--accent)',
          color: 'var(--card-bg)',
          fontWeight: 700,
          fontSize: '0.82rem',
          padding: '0.5rem 1rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.4rem',
          whiteSpace: 'nowrap'
        }}
      >
        {copied ? <Check size={16} /> : <Share2 size={16} />}
        {copied ? 'Summary Copied!' : 'Copy Summary Card'}
      </button>
    </div>
  );
};
