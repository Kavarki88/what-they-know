import React from 'react';
import { Info } from 'lucide-react';

interface CoverageProps {
  span: string;
  sourceCount: number;
  locationState: 'ready' | 'on-device' | 'absent';
}

export const Coverage: React.FC<CoverageProps> = ({ span, sourceCount, locationState }) => {
  const locNote =
    locationState === 'on-device'
      ? 'your location history is encrypted on your phone, so it\'s not in this export'
      : locationState === 'ready'
      ? 'your location history is included'
      : 'no location data in this export';

  return (
    <div style={{
      background: 'var(--surface-1)',
      border: '1px solid var(--border)',
      borderRadius: '8px',
      padding: '0.65rem 1rem',
      marginBottom: '1.25rem',
      display: 'flex',
      alignItems: 'center',
      gap: '0.5rem',
      fontSize: '0.8rem',
      color: 'var(--text-muted)'
    }}>
      <Info size={14} color="var(--accent)" style={{ flexShrink: 0 }} />
      <span>
        This covers <strong>{span}</strong> of your activity across {sourceCount} {sourceCount === 1 ? 'source' : 'sources'} — {locNote}.
      </span>
    </div>
  );
};
