import React, { useState, useLayoutEffect } from 'react';
import { MirrorModule } from './modules/mirror/Mirror';
import { ExportsModule } from './modules/exports/Exports';
import { InboxModule } from './modules/inbox/Inbox';
import type { InboxAnalysisReport } from './modules/inbox/types';
import { RefreshCw, ShieldAlert, Lock, Zap } from 'lucide-react';

export const App: React.FC = () => {
  const [resetKey, setResetKey] = useState(0);
  // Inbox lives in a sibling module; lift its report up so the Exports module's
  // Tier-3 flow can optionally fuse inbox signals into the analysis payload.
  const [inboxReport, setInboxReport] = useState<InboxAnalysisReport | null>(null);

  const handleClearAll = () => {
    setInboxReport(null);
    setResetKey(prev => prev + 1);
  };

  // Viewport reveal on the top-level module cards (IntersectionObserver;
  // CSS handles reduced-motion and print by forcing full opacity).
  // useLayoutEffect so the hidden class lands before first paint.
  useLayoutEffect(() => {
    const cards = document.querySelectorAll('.card');
    const io = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('revealed');
          io.unobserve(entry.target);
        }
      }
    }, { threshold: 0.08 });
    cards.forEach(c => { c.classList.add('reveal'); io.observe(c); });
    // Failsafe: content must never stay hidden if observer callbacks are
    // delayed (hidden tab, odd embedding) — reveal everything after 2.5s.
    const failsafe = setTimeout(() => cards.forEach(c => c.classList.add('revealed')), 2500);
    return () => { clearTimeout(failsafe); io.disconnect(); };
  }, [resetKey]);

  return (
    <div className="container" key={resetKey}>
      <header style={{ marginBottom: '2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.25rem' }}>
            <Zap color="#38bdf8" size={28} />
            <h1 style={{ fontSize: '2rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
              <span className="hero-text">What They Know</span> <span style={{ color: 'var(--text-muted)', fontSize: '1.1rem', fontWeight: 500 }}>Local Privacy X-Ray</span>
            </h1>
          </div>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>
            See what ad networks can figure out about you from your own data — worked out right here in your browser, never uploaded.
          </p>
        </div>
        <button className="btn btn-outline" onClick={handleClearAll} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
          <RefreshCw size={16} />
          Clear everything
        </button>
      </header>

      <div style={{ background: 'rgba(34, 197, 94, 0.07)', border: '1px solid #166534', padding: '0.85rem 1.25rem', borderRadius: '12px', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.9rem', color: '#86efac' }}>
        <Lock size={20} color="#4ade80" />
        <span><strong>Nothing you drop here ever leaves this page.</strong> Everything is worked out on your own device. Refresh, and it's all gone.</span>
      </div>

      <MirrorModule />
      <ExportsModule inboxReport={inboxReport} />
      <InboxModule onReport={setInboxReport} />

      <footer style={{ textAlign: 'center', marginTop: '3rem', padding: '1.5rem 0', borderTop: '1px solid var(--border)', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.5rem' }}>
          <ShieldAlert size={16} color="#38bdf8" />
          <span>No servers, no accounts, no tracking. Your data stays on your device.</span>
        </div>
        <div style={{ marginTop: '0.6rem', fontSize: '0.8rem' }}>
          <a
            href="https://github.com/sponsors/Kavarki88"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--text-muted)', textDecoration: 'none' }}
          >
            Free &amp; open-source — <span style={{ color: '#38bdf8', fontWeight: 600 }}>support this project →</span>
          </a>
        </div>
        <div style={{ marginTop: '0.5rem', fontSize: '0.72rem', color: 'var(--text-muted)', opacity: 0.7 }}>
          Analyzed locally with What They Know v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev'}
        </div>
      </footer>
    </div>
  );
};
