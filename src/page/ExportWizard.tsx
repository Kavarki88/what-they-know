import React, { useState } from 'react';
import {
  ChevronLeft, ExternalLink, Mail, CalendarClock, Clock, Eye,
  CheckCircle2, ArrowRight, FileArchive,
} from 'lucide-react';

// The export-acquisition funnel (roadmap addendum §1) — the biggest growth
// risk. Getting a Google/Meta export is slow and confusing, and "go make an
// export and come back" is where most people leave. This replaces the terse
// instructions blob with a real guided wizard, a "while you wait" state, and
// zero-backend re-engagement (a self-reminder email + a calendar file, both
// generated on-device — nothing is sent through us) so the visit isn't wasted
// and there's a frictionless way back.

type PlatformId = 'google' | 'instagram' | 'facebook';

// Abstract, annotated mocks of the one confusing step per platform — NOT
// screenshots of Google/Meta's UI (avoids shipping their copyrighted
// interfaces; nominative-use-safe). Flat, one accent, matches the app.
const C = { panel: '#131519', row: '#20242b', border: '#343b46', text: '#d7dae0', mute: '#8a92a0', accent: '#72ADD6', on: '#83BE97' };

const TakeoutMock: React.FC = () => (
  <svg viewBox="0 0 320 176" width="100%" style={{ maxWidth: 340, display: 'block' }} role="img" aria-label="Mock of Google Takeout: click Deselect all, then check only My Activity">
    <rect x="1" y="1" width="318" height="174" rx="8" fill={C.panel} stroke={C.border} />
    <text x="14" y="24" fill={C.text} fontSize="12" fontWeight="700" fontFamily="system-ui">Select data to include</text>
    {/* Deselect all — step 1 */}
    <rect x="196" y="12" width="80" height="20" rx="10" fill="none" stroke={C.accent} />
    <text x="236" y="26" fill={C.accent} fontSize="10" fontWeight="700" fontFamily="system-ui" textAnchor="middle">Deselect all</text>
    <text x="286" y="26" fill={C.accent} fontSize="10" fontFamily="system-ui">← 1</text>
    {/* rows */}
    {[
      { y: 46, label: 'My Activity', on: true, note: '← 2' },
      { y: 76, label: 'Chrome', on: false },
      { y: 106, label: 'Maps  (optional — adds location)', on: false, opt: true },
      { y: 136, label: 'Drive, Photos, …', on: false },
    ].map((r, i) => (
      <g key={i} opacity={r.on || r.opt ? 1 : 0.45}>
        <rect x="14" y={r.y} width="292" height="24" rx="5" fill={C.row} />
        <rect x="24" y={r.y + 6} width="12" height="12" rx="3" fill={r.on ? C.on : 'none'} stroke={r.on ? C.on : C.mute} />
        {r.on && <path d={`M27 ${r.y + 12} l2.5 2.5 l4.5 -5`} stroke="#131519" strokeWidth="1.6" fill="none" />}
        <text x="46" y={r.y + 16} fill={r.on ? C.text : C.mute} fontSize="11" fontWeight={r.on ? 700 : 400} fontFamily="system-ui">{r.label}</text>
        {r.note && <text x="300" y={r.y + 16} fill={C.accent} fontSize="10" fontWeight="700" fontFamily="system-ui" textAnchor="end">{r.note}</text>}
      </g>
    ))}
  </svg>
);

const MetaMock: React.FC = () => (
  <svg viewBox="0 0 320 152" width="100%" style={{ maxWidth: 340, display: 'block' }} role="img" aria-label="Mock of the Meta download form: choose HTML format, All time, include Ads information">
    <rect x="1" y="1" width="318" height="150" rx="8" fill={C.panel} stroke={C.border} />
    <text x="14" y="24" fill={C.text} fontSize="12" fontWeight="700" fontFamily="system-ui">Download your information</text>
    {/* Format */}
    <text x="14" y="52" fill={C.mute} fontSize="10" fontFamily="system-ui">Format</text>
    <rect x="70" y="42" width="52" height="20" rx="10" fill="none" stroke={C.accent} />
    <text x="96" y="56" fill={C.accent} fontSize="10" fontWeight="700" fontFamily="system-ui" textAnchor="middle">HTML</text>
    <rect x="130" y="42" width="52" height="20" rx="10" fill="none" stroke={C.border} />
    <text x="156" y="56" fill={C.mute} fontSize="10" fontFamily="system-ui" textAnchor="middle">JSON</text>
    <text x="196" y="56" fill={C.accent} fontSize="10" fontWeight="700" fontFamily="system-ui">← pick HTML</text>
    {/* Date range */}
    <text x="14" y="86" fill={C.mute} fontSize="10" fontFamily="system-ui">Date range</text>
    <rect x="70" y="76" width="70" height="20" rx="10" fill="none" stroke={C.accent} />
    <text x="105" y="90" fill={C.accent} fontSize="10" fontWeight="700" fontFamily="system-ui" textAnchor="middle">All time</text>
    {/* Include */}
    <rect x="14" y="112" width="292" height="26" rx="5" fill={C.row} />
    <rect x="24" y="119" width="12" height="12" rx="3" fill={C.on} stroke={C.on} />
    <path d="M27 125 l2.5 2.5 l4.5 -5" stroke="#131519" strokeWidth="1.6" fill="none" />
    <text x="46" y="129" fill={C.text} fontSize="11" fontWeight="700" fontFamily="system-ui">Ads information</text>
    <text x="300" y="129" fill={C.mute} fontSize="10" fontFamily="system-ui" textAnchor="end">the advertiser reveal</text>
  </svg>
);

const PLATFORM_MOCK: Record<PlatformId, React.FC> = {
  google: TakeoutMock,
  instagram: MetaMock,
  facebook: MetaMock,
};

interface Platform {
  id: PlatformId;
  name: string;
  speed: string;
  fastest?: boolean;
  deepLink: string;
  deepLinkLabel: string;
  reminderHours: number;
  fileHint: string;
  steps: React.ReactNode[];
  note?: string;
}

const PLATFORMS: Platform[] = [
  {
    id: 'google',
    name: 'Google',
    speed: 'Usually minutes to a few hours',
    fastest: true,
    deepLink: 'https://takeout.google.com/settings/takeout/custom/my_activity',
    deepLinkLabel: 'Open Google Takeout',
    reminderHours: 2,
    fileHint: 'takeout-*.zip',
    steps: [
      <>The button below opens <strong>Google Takeout</strong> pre-scoped to <strong>My Activity</strong> — your searches, Maps, and YouTube. That's all this tool needs.</>,
      <>If anything else is ticked, click <strong>“Deselect all”</strong>, then check only <strong>My Activity</strong>. (Leaving <strong>Maps</strong> on adds the precise-location reveal.)</>,
      <>Scroll down → <strong>Next step</strong> → <strong>Create export</strong>. Keep it as a single <code>.zip</code>.</>,
      <>Google emails you a download link when it's ready. Save the <code>.zip</code> — <strong>don't unzip it</strong> — and drop it on this page.</>,
    ],
    note: 'Selecting only My Activity keeps the export small and fast — the full Takeout is enormous and can take a day.',
  },
  {
    id: 'instagram',
    name: 'Instagram',
    speed: 'Usually up to a day',
    deepLink: 'https://accountscenter.instagram.com/info_and_permissions/dyi/',
    deepLinkLabel: 'Open Instagram download',
    reminderHours: 12,
    fileHint: 'instagram-*.zip',
    steps: [
      <>The button opens <strong>Accounts Center → Download your information</strong>. Choose <strong>Download or transfer information</strong> → your Instagram account.</>,
      <>Pick <strong>Some of your information</strong> and include <strong>Ads information</strong> (that's the “companies that have your contact info” reveal), or just choose <strong>All</strong>.</>,
      <>Set format to <strong>HTML</strong>, date range <strong>All time</strong>, then submit the request.</>,
      <>Meta emails you when it's ready. Download the <code>.zip</code> and drop it here.</>,
    ],
    note: 'Format must be HTML — this tool reads Meta’s HTML export, not JSON.',
  },
  {
    id: 'facebook',
    name: 'Facebook',
    speed: 'Usually up to a day',
    deepLink: 'https://accountscenter.facebook.com/info_and_permissions/dyi/',
    deepLinkLabel: 'Open Facebook download',
    reminderHours: 12,
    fileHint: 'facebook-*.zip',
    steps: [
      <>The button opens <strong>Accounts Center → Download your information</strong>. Choose <strong>Download or transfer information</strong> → your Facebook account.</>,
      <>Pick <strong>Some of your information</strong> and include <strong>Ads information</strong>, or choose <strong>All</strong>.</>,
      <>Set format to <strong>HTML</strong>, date range <strong>All time</strong>, then submit.</>,
      <>Download the <code>.zip</code> when Meta emails you, and drop it here.</>,
    ],
    note: 'Format must be HTML — this tool reads Meta’s HTML export, not JSON.',
  },
];

// The page to come back to — origin + path, no query/hash noise.
function returnUrl(): string {
  if (typeof window === 'undefined') return '';
  return window.location.origin + window.location.pathname;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

// ICS timestamps are UTC basic format: YYYYMMDDTHHMMSSZ.
function icsStamp(d: Date): string {
  return (
    d.getUTCFullYear().toString() +
    pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + 'T' +
    pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z'
  );
}

// A calendar reminder, generated entirely on-device and handed to the browser
// as a downloaded file. Nothing is sent anywhere.
function downloadReminder(p: Platform): void {
  const now = new Date();
  const start = new Date(now.getTime() + p.reminderHours * 3600_000);
  const end = new Date(start.getTime() + 15 * 60_000);
  const url = returnUrl();
  const uid = `wtk-${start.getTime()}@what-they-know`;
  const desc =
    `Your ${p.name} data export should be ready by now. Download the .zip ` +
    `(look for ${p.fileHint}) and open ${url} to see what ad networks can infer ` +
    `about you. Nothing is uploaded — it's all analyzed on your own device.`;
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Not Listening//Export Reminder//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${icsStamp(now)}`,
    `DTSTART:${icsStamp(start)}`,
    `DTEND:${icsStamp(end)}`,
    `SUMMARY:Your ${p.name} export is ready — see what they know (Not Listening)`,
    `DESCRIPTION:${desc.replace(/,/g, '\\,')}`,
    `URL:${url}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT0M',
    'ACTION:DISPLAY',
    `DESCRIPTION:Your ${p.name} export should be ready`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = 'check-your-export.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}

// A note-to-self the user sends from their own mail app — pre-filled with the
// way back and what to look for. mailto: opens their client; we send nothing.
function selfReminderHref(p: Platform): string {
  const url = returnUrl();
  const subject = 'Finish checking what ad networks know about me';
  const body =
    `I requested my ${p.name} data export. When it arrives (look for ${p.fileHint}):\n\n` +
    `1. Open ${url}\n` +
    `2. Drop the .zip on the page\n\n` +
    `Everything is analyzed on my own device — nothing is uploaded.\n\n${url}`;
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

const cardBase: React.CSSProperties = {
  background: 'var(--card-bg)',
  border: '1px solid var(--border)',
  borderRadius: '10px',
  padding: '1rem 1.15rem',
};

export const ExportWizard: React.FC = () => {
  const [platform, setPlatform] = useState<PlatformId | null>(null);
  const [requested, setRequested] = useState(false);

  const active = PLATFORMS.find(p => p.id === platform) ?? null;

  const scrollToMirror = () => {
    document.getElementById('instant-mirror')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const reset = () => { setPlatform(null); setRequested(false); };

  return (
    <div style={{ marginTop: '1rem', background: 'var(--surface-1)', border: '1px solid var(--border)', borderRadius: '12px', padding: '1.25rem' }}>
      {/* ── PLATFORM PICKER ─────────────────────────────────────────── */}
      {!active && (
        <>
          <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text)', marginBottom: '0.35rem' }}>
            No file yet? Get one in a few clicks.
          </div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 1rem' }}>
            Pick where you have an account. We'll walk you through the minimal export — and give you a way back when it's ready.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: '0.65rem' }}>
            {PLATFORMS.map(p => (
              <button
                key={p.id}
                onClick={() => setPlatform(p.id)}
                className="btn btn-outline"
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.25rem', padding: '0.85rem 1rem', textAlign: 'left', height: 'auto' }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700, fontSize: '0.95rem', color: 'var(--text)' }}>
                  {p.name}
                  {p.fastest && (
                    <span style={{ fontSize: '0.62rem', fontWeight: 700, color: 'var(--identity)', border: '1px solid #166534', borderRadius: '999px', padding: '0.05rem 0.4rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Fastest</span>
                  )}
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  <Clock size={12} /> {p.speed}
                </span>
              </button>
            ))}
          </div>
        </>
      )}

      {/* ── GUIDED STEPS ────────────────────────────────────────────── */}
      {active && !requested && (
        <>
          <button onClick={reset} className="btn btn-outline" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.78rem', padding: '0.3rem 0.6rem', marginBottom: '0.85rem' }}>
            <ChevronLeft size={14} /> Other platform
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.15rem' }}>
            <span style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text)' }}>Export your {active.name} data</span>
            {active.fastest && <span style={{ fontSize: '0.62rem', fontWeight: 700, color: 'var(--identity)', border: '1px solid #166534', borderRadius: '999px', padding: '0.05rem 0.4rem', textTransform: 'uppercase' }}>Fastest</span>}
          </div>
          <p style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0 0 0.9rem' }}>
            <Clock size={13} /> {active.speed}
          </p>

          <ol style={{ margin: '0 0 1rem', padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0.7rem', counterReset: 'step' }}>
            {active.steps.map((s, i) => (
              <li key={i} style={{ display: 'flex', gap: '0.7rem', fontSize: '0.86rem', color: 'var(--text)', lineHeight: 1.55 }}>
                <span style={{ flexShrink: 0, width: '1.5rem', height: '1.5rem', borderRadius: '999px', background: 'rgba(114, 173, 214, 0.12)', border: '1px solid rgba(114, 173, 214, 0.4)', color: 'var(--accent)', fontSize: '0.78rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>

          {(() => {
            const Mock = PLATFORM_MOCK[active.id];
            return Mock ? (
              <div style={{ margin: '0 0 1rem', padding: '0.75rem', background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '8px' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 700, marginBottom: '0.5rem' }}>
                  What you're looking for (illustration)
                </div>
                <Mock />
              </div>
            ) : null;
          })()}

          {active.note && (
            <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: '0 0 1rem', paddingLeft: '0.2rem', borderLeft: '2px solid var(--border)', paddingBlock: '0.1rem' }}>
              <span style={{ paddingLeft: '0.5rem' }}>{active.note}</span>
            </p>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
            <a
              href={active.deepLink}
              target="_blank"
              rel="noopener noreferrer"
              className="btn"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700 }}
            >
              {active.deepLinkLabel} <ExternalLink size={15} />
            </a>
            <button onClick={() => setRequested(true)} className="btn btn-outline" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <CheckCircle2 size={15} /> I've requested it
            </button>
          </div>
        </>
      )}

      {/* ── WHILE YOU WAIT ──────────────────────────────────────────── */}
      {active && requested && (
        <>
          <button onClick={() => setRequested(false)} className="btn btn-outline" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.78rem', padding: '0.3rem 0.6rem', marginBottom: '0.85rem' }}>
            <ChevronLeft size={14} /> Back to the steps
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.3rem' }}>
            <CheckCircle2 size={18} color="var(--identity)" />
            <span style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text)' }}>Nice — now {active.name} builds your file.</span>
          </div>
          <p style={{ fontSize: '0.85rem', color: 'var(--text)', margin: '0 0 1.1rem', lineHeight: 1.55 }}>
            {active.speed.toLowerCase().includes('day')
              ? "This one can take up to a day. You don't have to sit here — grab a way back and we'll be ready when your file is."
              : "This is usually quick. Grab a way back so you don't lose the thread, and see the instant preview below while you wait."}
          </p>

          {/* Re-engagement — both generated on-device, nothing sent through us */}
          <div style={{ ...cardBase, marginBottom: '0.85rem' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text)', marginBottom: '0.6rem' }}>Give yourself a way back</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
              <a href={selfReminderHref(active)} className="btn btn-outline" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                <Mail size={15} /> Email myself the link
              </a>
              <button onClick={() => downloadReminder(active)} className="btn btn-outline" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                <CalendarClock size={15} /> Remind me when it's ready
              </button>
            </div>
            <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', margin: '0.6rem 0 0' }}>
              Both are made right here on your device — the email opens your own mail app, the reminder is a calendar file you save. Nothing is sent through us.
            </p>
          </div>

          {/* The Instant Mirror as the immediate payoff for the wait */}
          <div onClick={scrollToMirror} style={{ ...cardBase, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.7rem', marginBottom: '0.85rem', background: 'rgba(114, 173, 214, 0.06)', borderColor: 'rgba(114, 173, 214, 0.3)' }}>
            <Eye size={20} color="var(--accent)" style={{ flexShrink: 0 }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text)' }}>Don't wait empty-handed</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                See what this page already knows about you — no file needed. <span style={{ color: 'var(--accent)', fontWeight: 600, whiteSpace: 'nowrap' }}>Show me →</span>
              </div>
            </div>
          </div>

          {/* Frictionless re-entry */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            <FileArchive size={16} color="var(--accent)" />
            <span>When your <code>.zip</code> arrives, just drop it at the top of this box — no account, nothing to log in to. <ArrowRight size={13} style={{ verticalAlign: 'middle' }} /></span>
          </div>
        </>
      )}
    </div>
  );
};
