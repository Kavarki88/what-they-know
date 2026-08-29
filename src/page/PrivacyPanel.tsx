import React, { useState, useEffect } from 'react';
import { ShieldCheck, ChevronDown, ChevronUp, Lock, Scale } from 'lucide-react';

interface PrivacyPanelProps {
  // Bumped when the narrative's privacy span is tapped — opens the CSP proof
  // so the boldest claim is also the most immediately verifiable (v5.0 §2).
  openProofSignal?: number;
}

export const PrivacyPanel: React.FC<PrivacyPanelProps> = ({ openProofSignal }) => {
  const [expanded, setExpanded] = useState(false);
  const [legalExpanded, setLegalExpanded] = useState(false);

  useEffect(() => {
    if (openProofSignal) setExpanded(true);
  }, [openProofSignal]);

  return (
    <>
    <div style={{
      background: 'rgba(131, 190, 151, 0.06)',
      border: '1px solid rgba(131, 190, 151, 0.3)',
      borderRadius: '12px',
      padding: '1rem 1.25rem',
      marginTop: '2rem',
      marginBottom: '1rem'
    }}>
      <div
        onClick={() => setExpanded(!expanded)}
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          cursor: 'pointer'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--identity)', fontWeight: 700, fontSize: '0.9rem' }}>
          <ShieldCheck size={18} />
          <span>What Leaves This Page? (Inspectable Zero-Egress Privacy Policy)</span>
        </div>
        <button
          style={{ background: 'none', border: 'none', color: 'var(--identity)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.78rem' }}
        >
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          {expanded ? 'Hide Technical Proof' : 'Inspect CSP Proof'}
        </button>
      </div>

      <p style={{ fontSize: '0.83rem', color: '#dcfce7', marginTop: '0.4rem', marginBottom: expanded ? '0.75rem' : 0 }}>
        <strong>Nothing leaves this page except calls you explicitly trigger:</strong> the opt-in IP reveal, and — only if you run Tier 3 with your own API key — the reviewed, scrubbed payload sent directly to the model provider you chose. All parsing, scrubbing, and inference runs in local Web Workers; nothing is stored anywhere.
      </p>

      {expanded && (
        <div style={{ background: '#000000', padding: '0.75rem', borderRadius: '6px', fontSize: '0.75rem', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
          <div style={{ fontWeight: 700, color: 'var(--identity)', marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <Lock size={12} /> Active Content-Security-Policy (enforced by the browser):
          </div>
          <code style={{ color: 'var(--text-muted)', background: 'var(--card-bg)', padding: '0.2rem 0.4rem', borderRadius: '4px', display: 'block', wordBreak: 'break-all' }}>
            default-src 'self'; script-src 'self'; connect-src 'self' https://ipinfo.io https://api.anthropic.com https://api.openai.com https://generativelanguage.googleapis.com; img-src 'self' data:; worker-src 'self' blob:; object-src 'none'; form-action 'none'
          </code>
          <p style={{ marginTop: '0.4rem', margin: 0 }}>
            The four allowed hosts are the opt-in IP reveal and the three Tier-3 BYOK providers — each reachable only by your explicit action. Verify in your browser's <strong>Network tab</strong>: parsing an archive produces zero outbound requests. There is no analytics, no telemetry, no backend, and no storage (no cookies, no localStorage) — refresh and everything is gone.
          </p>
        </div>
      )}
    </div>

    {/* Roadmap 3.5: legal & disclaimers. Plain-language draft pending counsel review. */}
    <div style={{
      background: 'rgba(148, 163, 184, 0.06)',
      border: '1px solid var(--border)',
      borderRadius: '12px',
      padding: '1rem 1.25rem',
      marginBottom: '1rem'
    }}>
      <div
        onClick={() => setLegalExpanded(!legalExpanded)}
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-muted)', fontWeight: 700, fontSize: '0.9rem' }}>
          <Scale size={18} />
          <span>Terms, Disclaimers & Data Handling</span>
        </div>
        <button style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.78rem' }}>
          {legalExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          {legalExpanded ? 'Hide' : 'Read'}
        </button>
      </div>

      {legalExpanded && (
        <div style={{ marginTop: '0.75rem', fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.6, display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <p><strong style={{ color: 'var(--text)' }}>Inferences, not facts.</strong> Everything this tool shows you — personas, intents, predictions, "what advertisers know" — is an <strong>inference</strong> reconstructed from your own export, the same way an ad network would guess. Predictions are illustrations of what your data makes guessable, not certainties, and nothing here is a statement about what any company actually knows or does.</p>
          <p><strong style={{ color: 'var(--text)' }}>Not affiliated.</strong> This tool is not affiliated with, endorsed by, or connected to Google, Meta, Anthropic, OpenAI, or any other company named in your data or in the interface. Product names appear only to describe your export's contents.</p>
          <p><strong style={{ color: 'var(--text)' }}>Your data, your device.</strong> Archives are parsed in your browser's memory and never uploaded, stored, or logged by this tool. There are no accounts, cookies, or persistence of any kind. If you use Tier 2 (copy a prompt) or Tier 3 (your own API key), you are choosing to send the previewed, scrubbed text to the AI provider you selected — their data-handling terms then apply to that text. The scrub is a best-effort safeguard, not a guarantee; the review screen exists so you can read every query before anything leaves.</p>
          <p><strong style={{ color: 'var(--text)' }}>No professional advice.</strong> Nothing here is legal, medical, financial, or security advice.</p>
          <p><strong style={{ color: 'var(--text)' }}>As is.</strong> Provided "as is", without warranty of any kind. Use at your own discretion.</p>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>Plain-language draft — pending formal legal review before any paid release.</p>
        </div>
      )}
    </div>
    </>
  );
};
