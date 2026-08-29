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
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.4rem' }}>
            <Zap color="var(--accent)" size={26} />
            <h1 style={{ fontSize: 'clamp(1.7rem, 1.35rem + 1.1vw, 2.15rem)', fontWeight: 600, letterSpacing: '-0.02em', margin: 0 }}>
              Not Listening
            </h1>
          </div>
          <p style={{ color: 'var(--text-muted)', fontSize: '1rem', maxWidth: '54ch', lineHeight: 1.55, margin: 0 }}>
            <strong style={{ color: 'var(--text)', fontWeight: 500 }}>Your phone isn’t listening.</strong> See what they already know about you — figured out right here in your browser, from your own data, never uploaded.
          </p>
        </div>
        <button className="btn btn-outline" onClick={handleClearAll} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
          <RefreshCw size={16} />
          Clear everything
        </button>
      </header>

      <div style={{ background: 'rgba(131, 190, 151, 0.06)', border: '1px solid rgba(131, 190, 151, 0.22)', padding: '0.85rem 1.25rem', borderRadius: '10px', marginBottom: '2rem', display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.9rem', color: '#a9cdb5' }}>
        <Lock size={18} color="var(--identity)" />
        <span><strong style={{ color: 'var(--text)', fontWeight: 500 }}>Nothing you drop here ever leaves this page.</strong> Everything is worked out on your own device. Refresh, and it’s all gone.</span>
      </div>

      <MirrorModule />
      <ExportsModule inboxReport={inboxReport} />
      <InboxModule onReport={setInboxReport} />

      <footer style={{ textAlign: 'center', marginTop: '3rem', padding: '1.5rem 0', borderTop: '1px solid var(--border)', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.5rem' }}>
          <ShieldAlert size={16} color="var(--accent)" />
          <span>No servers, no accounts, no tracking. Your data stays on your device.</span>
        </div>
        <div style={{ marginTop: '0.6rem', fontSize: '0.8rem' }}>
          <a
            href="https://ko-fi.com/benreed85184"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--text-muted)', textDecoration: 'none' }}
          >
            Free &amp; open-source — <span style={{ color: 'var(--accent)', fontWeight: 600 }}>support this project →</span>
          </a>
        </div>
        <div style={{ marginTop: '0.5rem', fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: 'var(--text-faint)' }}>
          Not Listening v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev'} · notlistening.app
        </div>
      </footer>
    </div>
  );
};
