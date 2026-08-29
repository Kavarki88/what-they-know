import React, { useState, useMemo } from 'react';
import type { SynthData } from '../modules/exports/phonePrompt';
import { buildPrompt } from '../modules/exports/phonePrompt';
import { buildRawPrompt } from '../modules/exports/phonePromptRaw';
import { buildVerdict } from '../modules/exports/phoneVerdict';
import type { Act } from '../modules/exports/myActivity';
import {
  MicOff,
  Copy,
  Check,
  X,
  AlertTriangle,
  Sparkles,
  Camera,
  Compass
} from 'lucide-react';

export interface ExtendedSynthData extends SynthData {
  acts?: Act[];
}

interface PhoneListeningModalProps {
  synth: ExtendedSynthData;
  onClose: () => void;
}

export const PhoneListeningModal: React.FC<PhoneListeningModalProps> = ({ synth, onClose }) => {
  const [includeSensitive, setIncludeSensitive] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [useRawPrompt, setUseRawPrompt] = useState(true);
  // Review screen state (v4.1 §4): amber queries are REMOVED unless the user
  // re-includes them one by one; red queries are never includable.
  const [allowedFlagged, setAllowedFlagged] = useState<Set<string>>(new Set());
  const [showReview, setShowReview] = useState(false);

  const toggleFlagged = (q: string) => {
    setAllowedFlagged(prev => {
      const next = new Set(prev);
      const k = q.toLowerCase();
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const rawResult = useMemo(
    () => buildRawPrompt(synth.acts || [], { includeSensitive, removeFlagged: true, allowedFlagged }),
    [synth.acts, includeSensitive, allowedFlagged]
  );
  const promptText = useMemo(() => (useRawPrompt && rawResult.prompt ? rawResult.prompt : buildPrompt(synth, includeSensitive)), [useRawPrompt, rawResult, synth, includeSensitive]);
  const verdict = useMemo(() => buildVerdict(synth), [synth]);

  const handleCopyPrompt = () => {
    navigator.clipboard.writeText(promptText);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 3000);
  };

  return (
      <div id="section-phone" className="modal-box" style={{
        background: 'var(--surface-1)',
        border: '1px solid rgba(114, 173, 214, 0.4)',
        borderRadius: '14px',
        padding: '1.5rem',
        marginBottom: '1.5rem',
        position: 'relative'
      }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--accent)', fontWeight: 700, fontSize: '1.1rem' }}>
            <MicOff size={22} />
            <span>Is My Phone Listening? (Ad Prediction Verdict)</span>
          </div>
          <button
            onClick={onClose}
            title="Collapse"
            style={{ background: 'none', border: '1px solid var(--border)', borderRadius: '6px', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
          >
            <X size={14} /> Hide
          </button>
        </div>

        {/* V4.1 SAFETY SURFACE AUDIT BAR */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: '0.75rem', marginBottom: '1.25rem' }}>
          <div style={{ background: 'rgba(131, 190, 151, 0.1)', border: '1px solid rgba(131, 190, 151, 0.3)', borderRadius: '8px', padding: '0.65rem 0.85rem' }}>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Clean Behavior Signals</div>
            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--success)' }}>{rawResult.included.length} Queries</div>
          </div>

          <div style={{ background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.3)', borderRadius: '8px', padding: '0.65rem 0.85rem' }}>
            <div style={{ fontSize: '0.72rem', color: 'var(--warning)', fontWeight: 700, textTransform: 'uppercase' }}>Flagged Orgs & Names</div>
            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--warning)' }}>
              {rawResult.flaggedAmber.length} Flagged
              {allowedFlagged.size > 0 && <span style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--warning)' }}> · {allowedFlagged.size} re-included by you</span>}
            </div>
          </div>

          <div style={{ background: 'rgba(224, 138, 128, 0.1)', border: '1px solid rgba(224, 138, 128, 0.3)', borderRadius: '8px', padding: '0.65rem 0.85rem' }}>
            <div style={{ fontSize: '0.72rem', color: 'var(--exposure)', fontWeight: 700, textTransform: 'uppercase' }}>Withheld Sensitive</div>
            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--danger)' }}>{rawResult.heldRed.length} Held Back</div>
          </div>
        </div>

        {/* V4.1 §4 REVIEW SCREEN — read exactly what leaves before anything is copied */}
        <div style={{ marginBottom: '1.25rem' }}>
          <button
            className="btn btn-outline"
            onClick={() => setShowReview(!showReview)}
            style={{ fontSize: '0.8rem', padding: '0.45rem 0.85rem', width: '100%', fontWeight: 700 }}
          >
            {showReview ? '▲ Hide the review' : `▼ Review exactly what leaves (${rawResult.included.length} queries) — and what was held back`}
          </button>

          {showReview && (
            <div style={{ marginTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {/* GREEN — goes in the prompt */}
              <div style={{ background: 'rgba(131, 190, 151, 0.06)', border: '1px solid rgba(131, 190, 151, 0.3)', borderRadius: '8px', padding: '0.75rem 0.85rem' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.4rem' }}>
                  IN THE PROMPT — every query below will be in what you copy:
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', maxHeight: '160px', overflowY: 'auto' }}>
                  {rawResult.included.map((q, i) => (
                    <span key={i} className="tag" style={{ background: '#052e16', color: '#bbf7d0', border: '1px solid #166534', fontSize: '0.72rem' }}>{q}</span>
                  ))}
                </div>
              </div>

              {/* AMBER — removed by default, per-query re-include */}
              {rawResult.flaggedAmber.length > 0 && (
                <div style={{ background: 'rgba(245, 158, 11, 0.06)', border: '1px solid rgba(245, 158, 11, 0.3)', borderRadius: '8px', padding: '0.75rem 0.85rem' }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--warning)', marginBottom: '0.2rem' }}>
                    REMOVED — these might identify you (employer, client, a named person):
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
                    You're the best judge of what identifies you. Tick a query to put it back in — everything unticked stays out.
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', maxHeight: '160px', overflowY: 'auto' }}>
                    {rawResult.flaggedAmber.map((q, i) => (
                      <label key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.78rem', color: allowedFlagged.has(q.toLowerCase()) ? 'var(--warning)' : 'var(--text-muted)', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={allowedFlagged.has(q.toLowerCase())}
                          onChange={() => toggleFlagged(q)}
                          style={{ accentColor: 'var(--warning)', flexShrink: 0 }}
                        />
                        <span style={{ textDecoration: allowedFlagged.has(q.toLowerCase()) ? 'none' : 'line-through' }}>{q}</span>
                      </label>
                    ))}
                  </div>
                  {allowedFlagged.size > 0 && (
                    <button
                      className="btn btn-outline"
                      onClick={() => setAllowedFlagged(new Set())}
                      style={{ fontSize: '0.7rem', padding: '0.25rem 0.55rem', marginTop: '0.5rem' }}
                    >
                      Remove all again
                    </button>
                  )}
                </div>
              )}

              {/* RED — never included */}
              {rawResult.heldRed.length > 0 && (
                <div style={{ background: 'rgba(224, 138, 128, 0.06)', border: '1px solid rgba(224, 138, 128, 0.3)', borderRadius: '8px', padding: '0.75rem 0.85rem' }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--exposure)', marginBottom: '0.2rem' }}>
                    WITHHELD FOR YOUR PRIVACY ({rawResult.heldRed.length}) — health, named individuals, financial, political:
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
                    Shown here so you can verify — these are never added to the shareable prompt.
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', maxHeight: '120px', overflowY: 'auto' }}>
                    {rawResult.heldRed.map((q, i) => (
                      <span key={i} className="tag" style={{ background: 'var(--surface-3)', color: 'var(--text-muted)', border: '1px solid var(--surface-3)', fontSize: '0.72rem' }}>{q}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sensitive Toggle */}
        <div style={{
          background: 'rgba(234, 179, 8, 0.08)',
          border: '1px solid rgba(234, 179, 8, 0.3)',
          borderRadius: '8px',
          padding: '0.75rem 1rem',
          marginBottom: '1.25rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
          flexWrap: 'wrap'
        }}>
          <div style={{ flex: 1, fontSize: '0.8rem', color: 'var(--warning)' }}>
            <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--warning)', marginBottom: '0.2rem' }}>
              <AlertTriangle size={14} />
              <span>Sensitive Traits Control</span>
            </div>
            Include sensitive inferences (health, political)? Excluded by default so you never share sensitive traits externally.
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text)' }}>
            <input
              type="checkbox"
              checked={includeSensitive}
              onChange={e => setIncludeSensitive(e.target.checked)}
              style={{ width: '16px', height: '16px', accentColor: 'var(--accent)', cursor: 'pointer' }}
            />
            <span>Include Sensitive</span>
          </label>
        </div>

        {/* OUTPUT B: OFFLINE VERDICT CARD */}
        <div style={{
          background: 'rgba(114, 173, 214, 0.06)',
          border: '1px solid rgba(114, 173, 214, 0.4)',
          borderRadius: '12px',
          padding: '1.25rem 1.5rem',
          marginBottom: '1.5rem'
        }}>
          <h3 style={{ fontSize: '1.15rem', color: 'var(--accent)', marginTop: 0, marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Sparkles size={18} /> {verdict.headline}
          </h3>

          <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: '1.5', marginBottom: '1rem' }}>
            In the last month, your own search activity revealed your future intentions far better than a microphone ever could:
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.25rem' }}>
            {verdict.bullets.map((b, i) => (
              <div key={i} style={{ background: 'var(--surface-1)', border: '1px solid var(--border)', borderRadius: '8px', padding: '0.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
                  <strong style={{ fontSize: '0.95rem', color: 'var(--text)' }}>
                    {b.term} ({b.count} searches)
                  </strong>
                  <span style={{ fontSize: '0.72rem', background: 'var(--accent-hover)', color: 'var(--text)', padding: '0.15rem 0.5rem', borderRadius: '4px', fontWeight: 700 }}>
                    Predicted Action
                  </span>
                </div>
                <p style={{ fontSize: '0.83rem', color: 'var(--text-muted)', margin: '0.2rem 0' }}>
                  <strong>Next 2–3 Weeks:</strong> You will likely {b.next}.
                </p>
                <p style={{ fontSize: '0.83rem', color: 'var(--intent)', margin: 0, fontWeight: 600 }}>
                  <strong>Upcoming Ads:</strong> Expect retargeted ads for <span style={{ fontWeight: 700 }}>{b.ads}</span>.
                </p>
              </div>
            ))}
          </div>

          <p style={{ fontSize: '0.9rem', color: 'var(--text)', fontWeight: 600, lineHeight: '1.5', background: 'var(--surface-1)', padding: '0.85rem', borderRadius: '8px', border: '1px solid var(--border)', margin: 0 }}>
            {verdict.conclusion}
          </p>
        </div>

        {/* SCREENSHOT PROOF NUDGE */}
        <div style={{
          background: 'var(--card-bg)',
          border: '1px dashed var(--accent)',
          borderRadius: '12px',
          padding: '0.85rem 1.1rem',
          marginBottom: '1.5rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          fontSize: '0.82rem',
          color: 'var(--text-muted)'
        }}>
          <Camera size={20} color="var(--accent)" style={{ flexShrink: 0 }} />
          <div>
            <strong>Self-Validating Proof:</strong> Take a screenshot of this verdict right now. When these exact ads pop up on your Instagram, YouTube, or web feeds over the next few weeks, you'll know why!
          </div>
        </div>

        {/* OUTPUT A: PORTABLE AI PROMPT (RAW TIME-BUCKETED DEFAULT) */}
        <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '12px', padding: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
            <div>
              <strong style={{ fontSize: '0.95rem', color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Compass size={16} /> Portable AI Prompt (Output A — Time-Bucketed Raw Searches)
              </strong>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: '0.15rem 0 0 0' }}>
                {rawResult.included.length > 0
                  ? `Contains ${rawResult.included.length} deduplicated, PII-scrubbed searches across 3 weeks. The LLM performs its own clustering.`
                  : 'Copy and paste this PII-scrubbed summary into ChatGPT, Claude, or Gemini.'}
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <button
                className="btn btn-outline"
                onClick={() => setUseRawPrompt(!useRawPrompt)}
                style={{ fontSize: '0.72rem', padding: '0.3rem 0.6rem' }}
              >
                {useRawPrompt ? 'Switch to Summary Prompt' : 'Switch to Raw-Query Prompt'}
              </button>
              <button
                className="btn"
                onClick={handleCopyPrompt}
                style={{
                  background: copiedPrompt ? 'var(--success)' : 'var(--accent)',
                  color: 'var(--card-bg)',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  padding: '0.45rem 0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem'
                }}
              >
                {copiedPrompt ? <Check size={14} /> : <Copy size={14} />}
                {copiedPrompt ? 'Prompt Copied!' : 'Copy Portable Prompt'}
              </button>
            </div>
          </div>

          <pre style={{
            background: '#000000',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            padding: '0.85rem',
            fontSize: '0.75rem',
            color: 'var(--text-muted)',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            maxHeight: '220px',
            overflowY: 'auto',
            margin: 0
          }}>
            {promptText}
          </pre>
        </div>

        {/* Footer */}
        <div style={{ marginTop: '1.25rem', display: 'flex', justifyContent: 'flex-end' }}>
          <button
            className="btn btn-outline"
            onClick={onClose}
            style={{ fontSize: '0.82rem', padding: '0.45rem 1rem' }}
          >
            Collapse
          </button>
        </div>
      </div>
  );
};
