import React from 'react';
import { Activity } from 'lucide-react';

interface TemporalViewProps {
  inferences: { label: string; count: number }[];
}

export const TemporalView: React.FC<TemporalViewProps> = ({ inferences }) => {
  if (!inferences || inferences.length === 0) return null;

  return (
    <div style={{
      background: 'var(--card-bg)',
      border: '1px solid var(--border)',
      borderRadius: '12px',
      padding: '1.25rem',
      marginBottom: '1.5rem'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--accent)', fontWeight: 700, fontSize: '0.95rem', marginBottom: '0.5rem' }}>
        <Activity size={18} />
        <span>Temporal Interest Volume Trends (Identity vs. Active Spikes)</span>
      </div>
      <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '0.85rem' }}>
        Lifetime categories form a steady baseline, while active intents surge over recent 30-day windows.
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        {inferences.slice(0, 5).map((inf, i) => (
          <div key={i} style={{ background: 'var(--surface-1)', padding: '0.6rem 0.85rem', borderRadius: '6px', border: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text)', fontWeight: 600, marginBottom: '0.3rem' }}>
              <span>{inf.label}</span>
              <span style={{ color: 'var(--accent)' }}>{inf.count.toLocaleString()} volume</span>
            </div>
            <div style={{ background: 'var(--surface-3)', height: '6px', borderRadius: '3px', overflow: 'hidden' }}>
              <div
                style={{
                  background: 'var(--accent)',
                  height: '100%',
                  width: `${Math.min(100, (inf.count / (inferences[0].count || 1)) * 100)}%`
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
