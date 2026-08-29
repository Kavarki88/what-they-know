import React, { useState, useEffect } from 'react';
import { collectDeviceTelemetry, DeviceTelemetry } from './fingerprint';
import { Eye, MapPin, Fingerprint, ChevronDown, ChevronUp } from 'lucide-react';

export const MirrorModule: React.FC = () => {
  const [telemetry, setTelemetry] = useState<DeviceTelemetry | null>(null);
  const [ipData, setIpData] = useState<Record<string, unknown> | null>(null);
  const [loadingIp, setLoadingIp] = useState(false);
  const [ipError, setIpError] = useState<string | null>(null);
  const [showFingerprint, setShowFingerprint] = useState(false);

  useEffect(() => {
    collectDeviceTelemetry().then(setTelemetry);
  }, []);

  const handleIpLookup = async () => {
    setLoadingIp(true);
    setIpError(null);
    try {
      const res = await fetch('https://ipinfo.io/json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setIpData(data);
    } catch (err: unknown) {
      setIpError(err instanceof Error ? err.message : 'Lookup failed');
    } finally {
      setLoadingIp(false);
    }
  };

  if (!telemetry) return <div className="card">Reading what this page can see…</div>;

  const place = ipData ? [ipData.city, ipData.region, ipData.country].filter(Boolean).join(', ') : '';

  return (
    <div className="card" id="instant-mirror">
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
        <Eye color="var(--accent)" size={24} />
        <h2 style={{ fontSize: '1.25rem' }}>What This Page Already Knows About You</h2>
      </div>
      <p style={{ color: 'var(--text-muted)', marginBottom: '1.25rem' }}>
        You haven't logged in or uploaded anything — but every website you open can already see a few things about you. The one that matters most: <strong style={{ color: 'var(--text)' }}>roughly where you are.</strong>
      </p>

      {/* PRIMARY: location / IP — the part a real person cares about */}
      {!ipData ? (
        <div style={{ background: 'var(--surface-1)', border: '1px solid var(--border)', borderRadius: '10px', padding: '1.25rem', textAlign: 'center' }}>
          <MapPin size={28} color="var(--accent)" style={{ margin: '0 auto 0.5rem' }} />
          <p style={{ fontSize: '0.95rem', color: 'var(--text-muted)', margin: '0 auto 0.85rem', maxWidth: '46ch' }}>
            From your connection alone — no login, no permission pop-up — a site can look up your location and internet provider. See what this page can find on you:
          </p>
          <button className="btn" onClick={handleIpLookup} disabled={loadingIp} style={{ fontWeight: 700 }}>
            {loadingIp ? 'Looking you up…' : 'Show what this page can see →'}
          </button>
          {ipError && <p style={{ color: 'var(--danger)', marginTop: '0.75rem', fontSize: '0.85rem' }}>Couldn't reach the lookup service: {ipError}</p>}
        </div>
      ) : (
        <div style={{ background: 'rgba(114, 173, 214, 0.06)', border: '1px solid rgba(114, 173, 214, 0.35)', borderRadius: '10px', padding: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--accent)', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.4rem' }}>
            <MapPin size={15} /> This page just found you here
          </div>
          {place && (
            <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--text)', lineHeight: 1.1, marginBottom: '0.35rem' }}>{place}</div>
          )}
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0 0 0.9rem' }}>
            Your internet provider is <strong>{String(ipData.org || 'unknown').replace(/^AS\d+\s*/, '')}</strong>. Every site you open sees this before you type a single character — it's one of the ways ads follow you from device to device on the same home network.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))', gap: '0.6rem', borderTop: '1px solid var(--border)', paddingTop: '0.85rem' }}>
            {([
              ['Public IP', ipData.ip],
              ['Approx. coordinates', ipData.loc],
              ['Postal code', ipData.postal],
            ] as [string, unknown][]).filter(([, v]) => v).map(([label, value]) => (
              <div key={label}>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' }}>{label}</div>
                <div style={{ fontSize: '0.88rem', color: 'var(--text)', fontWeight: 600, overflowWrap: 'anywhere' }}>{String(value)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECONDARY: the device fingerprint, tucked away — real, but not the lead */}
      <button
        onClick={() => setShowFingerprint(!showFingerprint)}
        className="btn btn-outline"
        style={{ marginTop: '1rem', width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', fontSize: '0.82rem' }}
      >
        <Fingerprint size={15} />
        {showFingerprint ? 'Hide the technical fingerprint' : 'Also show my device fingerprint (the invisible ID trackers use)'}
        {showFingerprint ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>

      {showFingerprint && (
        <div style={{ marginTop: '1rem' }}>
          <p style={{ fontSize: '0.83rem', color: 'var(--text-muted)', marginBottom: '0.85rem' }}>
            None of these are secret, and each is boring on its own — but combined they make a fingerprint (~{telemetry.estimatedEntropyBits} bits of it) unique enough to recognize you across sites <em>even with cookies turned off</em>.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
            <div style={{ background: 'var(--card-bg)', padding: '1rem', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.88rem', color: 'var(--text-muted)' }}>
              <div>CPU cores: <span style={{ color: 'var(--text)' }}>{telemetry.cores}</span></div>
              <div>Device RAM: <span style={{ color: 'var(--text)' }}>{telemetry.memoryGb ? `${telemetry.memoryGb} GB` : 'Hidden'}</span></div>
              <div>Screen: <span style={{ color: 'var(--text)' }}>{telemetry.screenResolution} ({telemetry.colorDepth}-bit @ {telemetry.devicePixelRatio}x)</span></div>
              <div>Timezone: <span style={{ color: 'var(--text)' }}>{telemetry.timezone}</span></div>
              <div>Graphics: <span style={{ color: 'var(--text)' }}>{telemetry.gpuRenderer || 'WebGL masked'}</span></div>
            </div>
            <div style={{ background: 'var(--card-bg)', padding: '1rem', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.88rem', color: 'var(--text-muted)' }}>
              <div>Canvas signature: <code style={{ color: 'var(--accent)' }}>{telemetry.canvasHash}</code></div>
              <div>Audio signature: <code style={{ color: 'var(--accent)' }}>{telemetry.audioHash}</code></div>
              <div>Platform: <span style={{ color: 'var(--text)' }}>{telemetry.platform}</span></div>
              <div>Fonts detected: <span style={{ color: 'var(--text)' }}>{telemetry.installedFonts.length}</span></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
