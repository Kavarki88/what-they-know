import React, { useState } from 'react';
import type { Act } from '../modules/exports/myActivity';
import type { Inference } from '../modules/exports/inference';
import type { InboxAnalysisReport } from '../modules/inbox/types';
import { buildAnalysisPayload } from '../modules/exports/analysisPayload';
import { buildRawPrompt } from '../modules/exports/phonePromptRaw';
import { runModelAnalysis, ModelAnalysisResult, ModelProvider, PROVIDER_DEFAULTS } from '../modules/exports/modelRunner';
import {
  ShieldCheck,
  Lock,
  Copy,
  Zap,
  X,
  Eye,
  Key,
  Sparkles,
  AlertCircle
} from 'lucide-react';

export type PrivacyTier = 'tier1' | 'tier2' | 'tier3';

interface PrivacyTierModalProps {
  acts: Act[];
  inferences: Inference[];
  youtube: string[];
  music: string[];
  currentTier: PrivacyTier;
  // BYOK key lives in the parent's React state: in-memory only, survives
  // closing this modal, dies on refresh or Purge. NEVER persisted —
  // localStorage would violate the nothing-persists non-negotiable.
  apiKey: string;
  onApiKeyChange: (key: string) => void;
  // Cross-source data, sent to the model only if the user opts in below.
  metaInferences?: { label: string }[];
  advertisers?: string[];
  inboxReport?: InboxAnalysisReport | null;
  // v5.0 §3: precise-location tokens (home address / suburb) derived locally.
  // Inferred PII stays Tier-1/local-only — passed here solely so the payload
  // builder can drop any query that names them before anything leaves.
  excludeLocations?: string[];
  onSelectTier: (tier: PrivacyTier) => void;
  onModelResult?: (res: ModelAnalysisResult) => void;
  onClose: () => void;
}

export const PrivacyTierModal: React.FC<PrivacyTierModalProps> = ({
  acts,
  inferences,
  youtube,
  music,
  currentTier,
  apiKey,
  onApiKeyChange,
  metaInferences = [],
  advertisers = [],
  inboxReport = null,
  excludeLocations = [],
  onSelectTier,
  onModelResult,
  onClose
}) => {
  const [selectedTier, setSelectedTier] = useState<PrivacyTier>(currentTier);
  const [provider, setProvider] = useState<ModelProvider>('anthropic');
  const [showPayloadPreview, setShowPayloadPreview] = useState(false);
  const [runningModel, setRunningModel] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  // Tier 3 sends data off-device, so it must pass through the same review the
  // manual tiers get. The user confirms they've read the payload before Run is
  // enabled — the last line of defense for identifiers the scrub can't detect
  // (a small employer/client name has no regex signature; v4.1 §1).
  const [reviewed, setReviewed] = useState(false);
  // Cross-source enrichment: OFF by default. Sends Meta demographics/advertisers
  // and inbox sender signals to the model — a much more identifying picture, so
  // it's an explicit separate opt-in from running Tier 3 at all.
  const [includeCrossSource, setIncludeCrossSource] = useState(false);
  const hasCrossSource = metaInferences.length > 0 || advertisers.length > 0 || !!inboxReport;

  const payload = buildAnalysisPayload(acts, inferences, youtube, music, false, {
    includeCrossSource,
    metaInferences,
    advertisers,
    inbox: inboxReport,
  }, excludeLocations);
  const raw = buildRawPrompt(acts, { includeSensitive: false });

  // A content change (opting cross-source in/out) invalidates a prior review.
  const setCrossSource = (v: boolean) => { setIncludeCrossSource(v); setReviewed(false); };

  const handleSaveTier = () => {
    onSelectTier(selectedTier);
    onClose();
  };

  const handleRunTier3 = async () => {
    if (!apiKey.trim()) {
      setModelError('Please enter a valid BYOK API Key for your provider.');
      return;
    }
    if (!reviewed) {
      setModelError('Please review the payload and confirm before sending it off-device.');
      return;
    }
    setRunningModel(true);
    setModelError(null);
    try {
      const res = await runModelAnalysis(payload, { provider, apiKey: apiKey.trim() });
      if (onModelResult) onModelResult(res);
      onSelectTier('tier3');
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setModelError(msg);
    } finally {
      setRunningModel(false);
    }
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      background: 'rgba(0, 0, 0, 0.85)',
      backdropFilter: 'blur(8px)',
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: 1000,
      padding: '1rem',
      overflowY: 'auto'
    }}>
      <div className="modal-box" style={{
        background: 'var(--surface-1)',
        border: '1px solid rgba(114, 173, 214, 0.4)',
        borderRadius: '16px',
        maxWidth: '820px',
        width: '100%',
        maxHeight: '92vh',
        overflowY: 'auto',
        padding: '1.75rem',
        boxShadow: '0 20px 50px rgba(0,0,0,0.8)',
        position: 'relative'
      }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--accent)', fontWeight: 700, fontSize: '1.1rem' }}>
            <ShieldCheck size={22} />
            <span>Select Your Privacy & Analysis Tier (v4.0 Architecture)</span>
          </div>
          <button
            onClick={onClose}
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex' }}
          >
            <X size={20} />
          </button>
        </div>

        {/* 3 TIERS GRID */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(230px, 100%), 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
          {/* TIER 1 */}
          <div
            onClick={() => setSelectedTier('tier1')}
            style={{
              background: selectedTier === 'tier1' ? 'rgba(131, 190, 151, 0.12)' : 'var(--card-bg)',
              border: selectedTier === 'tier1' ? '2px solid var(--success)' : '1px solid var(--border)',
              borderRadius: '12px',
              padding: '1.25rem',
              cursor: 'pointer',
              transition: 'background 0.2s ease, border-color 0.2s ease'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--success)', fontWeight: 700, fontSize: '0.95rem', marginBottom: '0.5rem' }}>
              <Lock size={18} />
              <span>Tier 1 — Offline (Default)</span>
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: '1.4', margin: '0 0 0.75rem 0' }}>
              100% local browser execution. Zero data leaves your device. Uses local heuristic fallback for intent cards.
            </p>
            <span style={{ fontSize: '0.72rem', background: 'var(--surface-3)', color: 'var(--text-muted)', padding: '0.15rem 0.5rem', borderRadius: '4px', fontWeight: 700 }}>
              Zero-Egress Guaranteed
            </span>
          </div>

          {/* TIER 2 */}
          <div
            onClick={() => setSelectedTier('tier2')}
            style={{
              background: selectedTier === 'tier2' ? 'rgba(114, 173, 214, 0.12)' : 'var(--card-bg)',
              border: selectedTier === 'tier2' ? '2px solid var(--accent)' : '1px solid var(--border)',
              borderRadius: '12px',
              padding: '1.25rem',
              cursor: 'pointer',
              transition: 'background 0.2s ease, border-color 0.2s ease'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--accent)', fontWeight: 700, fontSize: '0.95rem', marginBottom: '0.5rem' }}>
              <Copy size={18} />
              <span>Tier 2 — Manual Bridge</span>
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: '1.4', margin: '0 0 0.75rem 0' }}>
              Generates a PII-scrubbed portable prompt for you to copy & paste into ChatGPT, Claude, or Gemini yourself.
            </p>
            <span style={{ fontSize: '0.72rem', background: 'var(--surface-3)', color: 'var(--text-muted)', padding: '0.15rem 0.5rem', borderRadius: '4px', fontWeight: 700 }}>
              User Transport (Zero Infra)
            </span>
          </div>

          {/* TIER 3 */}
          <div
            onClick={() => setSelectedTier('tier3')}
            style={{
              background: selectedTier === 'tier3' ? 'rgba(114, 173, 214, 0.12)' : 'var(--card-bg)',
              border: selectedTier === 'tier3' ? '2px solid var(--accent)' : '1px solid var(--border)',
              borderRadius: '12px',
              padding: '1.25rem',
              cursor: 'pointer',
              transition: 'background 0.2s ease, border-color 0.2s ease'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--accent)', fontWeight: 700, fontSize: '0.95rem', marginBottom: '0.5rem' }}>
              <Zap size={18} />
              <span>Tier 3 — Integrated Analysis</span>
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: '1.4', margin: '0 0 0.75rem 0' }}>
              Connect your BYOK API Key. Sends PII-scrubbed payload directly from your browser & renders clean model cards.
            </p>
            <span style={{ fontSize: '0.72rem', background: 'var(--surface-3)', color: 'var(--text-muted)', padding: '0.15rem 0.5rem', borderRadius: '4px', fontWeight: 700 }}>
              Opt-In BYOK API Model
            </span>
          </div>
        </div>

        {/* TIER 3 SETUP PANEL */}
        {selectedTier === 'tier3' && (
          <div style={{ background: 'var(--card-bg)', border: '1px solid var(--accent-hover)', borderRadius: '12px', padding: '1.25rem', marginBottom: '1.5rem' }}>
            <strong style={{ fontSize: '0.95rem', color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.75rem' }}>
              <Key size={16} /> Tier 3 Client-Side BYOK Key Configuration
            </strong>

            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
              <select
                value={provider}
                onChange={e => setProvider(e.target.value as ModelProvider)}
                style={{
                  background: 'var(--surface-1)',
                  border: '1px solid var(--border)',
                  color: 'var(--text)',
                  borderRadius: '6px',
                  padding: '0.45rem 0.75rem',
                  fontSize: '0.82rem',
                  outline: 'none'
                }}
              >
                {(Object.keys(PROVIDER_DEFAULTS) as ModelProvider[]).map(p => (
                  <option key={p} value={p}>{PROVIDER_DEFAULTS[p].label}</option>
                ))}
              </select>

              <input
                type="password"
                placeholder={`Paste your ${PROVIDER_DEFAULTS[provider].keyHint} API Key`}
                value={apiKey}
                onChange={e => onApiKeyChange(e.target.value)}
                style={{
                  flex: 1,
                  minWidth: '240px',
                  background: 'var(--surface-1)',
                  border: '1px solid var(--border)',
                  color: 'var(--text)',
                  borderRadius: '6px',
                  padding: '0.45rem 0.75rem',
                  fontSize: '0.82rem',
                  outline: 'none'
                }}
              />
            </div>

            <p style={{ fontSize: '0.74rem', color: 'var(--text-muted)', margin: '0 0 0.85rem 0' }}>
              Your key is held in memory only — never written to localStorage or any storage. It's gone on refresh or "Clear everything". The call goes directly from your browser to the provider; no proxy, no backend. Anthropic supports Zero Data Retention, making it the privacy-preferred choice.
            </p>

            {/* CROSS-SOURCE OPT-IN — a distinct, higher-stakes choice than running Tier 3. */}
            {hasCrossSource && (
              <div style={{ background: includeCrossSource ? 'rgba(224, 138, 128, 0.08)' : 'var(--surface-1)', border: `1px solid ${includeCrossSource ? 'rgba(224, 138, 128, 0.4)' : 'var(--border)'}`, borderRadius: '8px', padding: '0.75rem 0.9rem', marginBottom: '0.85rem' }}>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.55rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={includeCrossSource}
                    onChange={e => setCrossSource(e.target.checked)}
                    style={{ width: 16, height: 16, marginTop: 2, accentColor: 'var(--danger)', flexShrink: 0 }}
                  />
                  <span style={{ fontSize: '0.82rem', color: 'var(--text)', fontWeight: 700 }}>
                    Also send my Meta profile + inbox signals (cross-source enrichment)
                  </span>
                </label>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.5, marginTop: '0.4rem' }}>
                  Off by default. Turning this on adds, to what leaves your device:
                  {metaInferences.length > 0 && <> your <strong style={{ color: 'var(--text)' }}>advertiser-inferred demographics</strong> (age, income band, education, relationship status)</>}
                  {advertisers.length > 0 && <>, a sample of the <strong style={{ color: 'var(--text)' }}>{advertisers.length.toLocaleString()} brands that hold your contact info</strong></>}
                  {inboxReport && <>, and the <strong style={{ color: 'var(--text)' }}>email services / senders behind your inbox</strong></>}
                  . This is a far more <strong style={{ color: 'var(--exposure)' }}>identifying</strong> picture than searches alone — it's who you are, not just what you're doing. Sensitive-category items and your own email address are still stripped, but only enable this if you're comfortable sending demographics and brand relationships to {PROVIDER_DEFAULTS[provider].label.split(' (')[0]}.
                </div>
              </div>
            )}

            {/* REVIEW GATE — this is the moment data leaves the device (v4.1 §4). */}
            <div style={{ background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.35)', borderRadius: '8px', padding: '0.75rem 0.9rem', marginBottom: '0.85rem' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--warning)', fontWeight: 700, marginBottom: '0.3rem' }}>
                This is the moment {raw.included.length} queries leave your device. Read them first.
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text)', lineHeight: 1.5 }}>
                {raw.heldRed.length} sensitive queries were withheld and {raw.flaggedAmber.length} possibly-identifying were removed automatically. But the scrub <strong>cannot detect every employer, client, or project name</strong> — those have no pattern to match. Open the payload below and make sure nothing in it identifies <em>you</em>. If it does, cancel: don't send.
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.6rem', fontSize: '0.8rem', color: 'var(--text)', cursor: 'pointer', fontWeight: 600 }}>
                <input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)} style={{ width: 16, height: 16, accentColor: 'var(--warning)' }} />
                I've read the payload — nothing in it identifies me.
              </label>
            </div>

            {modelError && (
              <div style={{ color: 'var(--danger)', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.75rem' }}>
                <AlertCircle size={14} /> {modelError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button
                className="btn btn-outline"
                onClick={() => setShowPayloadPreview(!showPayloadPreview)}
                style={{ fontSize: '0.78rem', padding: '0.35rem 0.65rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
              >
                <Eye size={12} /> {showPayloadPreview ? 'Hide Payload Preview' : 'Inspect Scrubbed Payload'}
              </button>

              <button
                className="btn"
                onClick={handleRunTier3}
                disabled={runningModel || !reviewed}
                title={!reviewed ? 'Confirm you have reviewed the payload first' : undefined}
                style={{
                  background: reviewed ? 'var(--accent)' : 'var(--border)',
                  color: reviewed ? 'var(--card-bg)' : 'var(--text-muted)',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  padding: '0.45rem 1rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  cursor: reviewed && !runningModel ? 'pointer' : 'not-allowed',
                }}
              >
                {runningModel ? <Sparkles size={14} className="spin" /> : <Zap size={14} />}
                {runningModel ? 'Running Model Analysis...' : 'Run Integrated Model Analysis'}
              </button>
            </div>

            {/* PAYLOAD PREVIEW DRAWER */}
            {showPayloadPreview && (
              <div style={{ marginTop: '1rem', background: '#000000', padding: '0.85rem', borderRadius: '8px', border: '1px solid var(--border)', maxHeight: '200px', overflowY: 'auto' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--accent)', marginBottom: '0.3rem' }}>
                  Exact PII-Scrubbed Payload Sent to Model API:
                </div>
                <pre style={{ fontSize: '0.72rem', color: 'var(--text-muted)', margin: 0, whiteSpace: 'pre-wrap' }}>
                  {JSON.stringify(payload, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div style={{ marginTop: '1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Active Tier: <strong style={{ color: selectedTier === 'tier1' ? 'var(--success)' : selectedTier === 'tier2' ? 'var(--accent)' : 'var(--accent)' }}>{selectedTier.toUpperCase()}</strong>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              className="btn btn-outline"
              onClick={onClose}
              style={{ fontSize: '0.82rem', padding: '0.45rem 1rem' }}
            >
              Cancel
            </button>
            <button
              className="btn"
              onClick={handleSaveTier}
              style={{
                background: 'var(--accent)',
                color: 'var(--card-bg)',
                fontSize: '0.82rem',
                fontWeight: 700,
                padding: '0.45rem 1rem'
              }}
            >
              Save Active Tier
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
