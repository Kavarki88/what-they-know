import React, { useState, useRef } from 'react';
import { InboxAnalysisReport } from './types';
import { Mail, Link2, AlertTriangle } from 'lucide-react';

interface InboxModuleProps {
  // Lifts the report to the parent so the Exports module can optionally fuse
  // inbox signals into the Tier-3 payload.
  onReport?: (report: InboxAnalysisReport | null) => void;
}

export const InboxModule: React.FC<InboxModuleProps> = ({ onReport }) => {
  const [parsing, setParsing] = useState(false);
  const [report, setReport] = useState<InboxAnalysisReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File) => {
    if (!file.name.endsWith('.mbox')) {
      setError('Please upload a valid .mbox archive file (from Google Takeout Mail or Apple Mail).');
      return;
    }
    setParsing(true);
    setError(null);

    const worker = new Worker(new URL('./mbox.worker.ts', import.meta.url), { type: 'module' });
    worker.postMessage(file);

    worker.onmessage = (e: MessageEvent<{ success: boolean; report?: InboxAnalysisReport; error?: string }>) => {
      setParsing(false);
      if (e.data.success && e.data.report) {
        setReport(e.data.report);
        onReport?.(e.data.report);
      } else {
        setError(e.data.error || 'Failed to process mbox file.');
      }
      worker.terminate();
    };

    worker.onerror = () => {
      setParsing(false);
      setError('Worker encountered an unhandled parsing error.');
      worker.terminate();
    };
  };

  return (
    <div className="card">
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
        <Mail color="var(--success)" size={24} />
        <h2 style={{ fontSize: '1.25rem' }}>See the Hidden Trackers in Your Email</h2>
      </div>
      <p style={{ color: 'var(--text-muted)', marginBottom: '1.25rem' }}>
        Drop your <code>.mbox</code> file exported from Google Takeout. The parser extracts behind-the-scenes email service providers (ESPs) via DKIM signatures, counts 1x1 surveillance pixels, and unmasks recipient emails hidden in tracking links.
      </p>

      <div
        className="drop-zone"
        onClick={() => fileRef.current?.click()}
        onDragOver={e => e.preventDefault()}
        onDrop={e => {
          e.preventDefault();
          if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
        }}
      >
        <input
          type="file"
          ref={fileRef}
          accept=".mbox"
          style={{ display: 'none' }}
          onChange={e => e.target.files?.[0] && handleFile(e.target.files[0])}
        />
        <Mail size={36} color="var(--success)" style={{ margin: '0 auto 0.5rem auto' }} />
        <div>{parsing ? 'Parsing RFC822 headers in worker stream...' : 'Click or drop .mbox file here'}</div>
      </div>

      {error && <p style={{ color: 'var(--danger)', marginTop: '1rem' }}>{error}</p>}

      {report && (
        <div style={{ marginTop: '1.5rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
            <div style={{ background: 'var(--card-bg)', padding: '1rem', borderRadius: '8px', border: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--danger)' }}>
                <AlertTriangle size={18} />
                <strong>Tracking Pixels</strong>
              </div>
              <p style={{ fontSize: '1.8rem', fontWeight: 700, marginTop: '0.5rem' }}>{report.totalTrackingPixels}</p>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>1x1 spy pixels embedded across {report.totalMessagesProcessed} emails</p>
            </div>

            <div style={{ background: 'var(--card-bg)', padding: '1rem', borderRadius: '8px', border: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--accent)' }}>
                <Link2 size={18} />
                <strong>Redirect Tracking Links</strong>
              </div>
              <p style={{ fontSize: '1.8rem', fontWeight: 700, marginTop: '0.5rem' }}>{report.totalClickTrackingLinks}</p>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Redirect wrappers intercepting user clicks</p>
            </div>
          </div>

          {report.decodedEmailLinks.length > 0 && (() => {
            // Almost every decode is the SAME address (yours) embedded across
            // many senders' tracking links — so report distinct addresses and
            // the number of links, not a raw count that implies many leaks.
            const distinct = [...new Set(report.decodedEmailLinks.map(m => m.foundEmail))];
            return (
              <div style={{ background: 'var(--surface-3)', border: '1px solid var(--warning)', padding: '1rem', borderRadius: '8px', marginBottom: '1.5rem' }}>
                <strong style={{ color: 'var(--warning)' }}>Your Email, Hidden Inside Tracking Links</strong>
                <p style={{ fontSize: '0.85rem', marginTop: '0.25rem', color: 'var(--warning)' }}>
                  {distinct.length === 1 ? 'Your address was' : `${distinct.length} addresses were`} found base64-encoded inside <strong>{report.decodedEmailLinks.length}</strong> tracking links — so a click ties the open back to you by name.
                </p>
                <div style={{ marginTop: '0.5rem' }}>
                  {distinct.slice(0, 5).map((email, i) => (
                    <div key={i} style={{ fontSize: '0.8rem', wordBreak: 'break-all', marginTop: '0.25rem' }}>
                      <span style={{ color: 'var(--warning)', fontWeight: 700 }}>Unmasked:</span> {email}
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          <div style={{ background: 'var(--card-bg)', padding: '1rem', borderRadius: '8px', border: '1px solid var(--border)' }}>
            <strong style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>Actual ESP Senders Behind Your Mail (Top {Math.min(report.dkimVendorsRanked.length, 25)} by DKIM):</strong>
            <div style={{ marginTop: '0.75rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {report.dkimVendorsRanked.slice(0, 25).map(([domain, count]) => (
                <div key={domain} style={{ background: 'var(--surface-3)', border: '1px solid var(--border)', padding: '0.4rem 0.8rem', borderRadius: '6px', fontSize: '0.85rem' }}>
                  <span style={{ color: 'var(--accent)', fontWeight: 600 }}>{domain}</span>: <span style={{ color: 'var(--text-muted)' }}>{count} emails</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
