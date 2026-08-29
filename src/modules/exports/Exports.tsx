import React, { useState, useRef } from 'react';
import type { Source } from '../../core/types';
import { canPopulate } from '../../core/source';
import { dedupe } from '../../core/normalize';
import { splitFieldSoup } from '../../core/splitLabels';
import { buildPersona } from './persona';
import { rankLocations } from './locations';
import { deriveHome } from './homeLocation';
import { showcase } from './showcase';
import { findConflicts } from './conflicts';
import type { Inference } from './inference';
import type { TermIntent } from './intent';
import { displayTitle, isHeadlineWorthy, confidencePhrase } from './intent';
import type { Act } from './myActivity';
import type { MapsPlacesResult } from './mapsPlaces';
import type { YouTubeInsightsResult } from './youtube';
import { fuse } from './fusion';
import { SummaryHero } from '../../page/SummaryHero';
import { NarrativeHero } from '../../page/NarrativeHero';
import { ExportWizard } from '../../page/ExportWizard';
import { buildNarrative, hasNarrative, modelNarrativeToSegments, pickPersonalAdvertisers } from './narrative';
import { Coverage } from '../../page/Coverage';
import { PrivacyPanel } from '../../page/PrivacyPanel';
import { TemporalView } from '../../page/TemporalView';
import { PhoneListeningModal } from '../../page/PhoneListeningModal';
import { PrivacyTierModal, PrivacyTier } from '../../page/PrivacyTierModal';
import type { ModelAnalysisResult } from './modelRunner';
import type { InboxAnalysisReport } from '../inbox/types';
import {
  FolderArchive,
  MapPin,
  Share2,
  Check,
  X,
  Search,
  ChevronDown,
  ChevronUp,
  Sparkles,
  UserCheck,
  Layers,
  Trash2,
  Plus,
  Eye,
  MessageSquare,
  FileText,
  Printer,
  ShieldCheck,
  Compass,
  Flame,
  Tv,
  Music,
  Merge,
  MicOff,
  Copy,
  Zap,
  AlertTriangle,
  Lock as LockIcon
} from 'lucide-react';

export interface MetaParsedResult {
  source: 'meta';
  businesses: ReturnType<typeof dedupe>;
  advertisers: ReturnType<typeof dedupe>;
  inferences: { display: string; kind: string }[];
  topicCount: number;
  locationsOfInterest: string[];
}

export interface GoogleParsedResult {
  source: 'google';
  locationState: 'ready' | 'on-device' | 'absent';
  locations: { name?: string; lat: number; lng: number; ts: string }[];
  totalLocationPoints: number;
  dateRangeSpan: string;
  searchQueries: string[];
  adsSeen: string[];
  adInteractionsCount: number;
  inferences: Inference[];
  termIntents: TermIntent[];
  ytInsights?: YouTubeInsightsResult;
  persona: string | null;
  piiData: Record<string, string[]>;
  topMapsPlaces: MapsPlacesResult;
  folderCounts: Record<string, number>;
  acts?: Act[];
}

export type ExportParseResult = MetaParsedResult | GoogleParsedResult;

export interface ArchiveItem {
  id: string;
  filename: string;
  size: number;
  source: Source;
  result: ExportParseResult;
}

const DEMOGRAPHIC_KINDS = new Set([
  'income',
  'education',
  'relationship',
  'travel',
  'birthday',
  'age',
  'family',
  'housing',
  'in_market'
]);

function formatDateBadge(timeStr?: string): string {
  if (!timeStr) return '';
  try {
    const d = new Date(timeStr);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  } catch {
    return '';
  }
}

interface ExportsModuleProps {
  inboxReport?: InboxAnalysisReport | null;
}

export const ExportsModule: React.FC<ExportsModuleProps> = ({ inboxReport = null }) => {
  const [archives, setArchives] = useState<ArchiveItem[]>([]);
  const [parsing, setParsing] = useState(false);
  const [parsingStatus, setParsingStatus] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllSearchQueries, setShowAllSearchQueries] = useState(false);
  const [showPiiDetails, setShowPiiDetails] = useState(false);
  const [showAllTimeYt, setShowAllTimeYt] = useState(false);
  const [showPhoneModal, setShowPhoneModal] = useState(false);
  const [privacyTier, setPrivacyTier] = useState<PrivacyTier>('tier1');
  const [showTierModal, setShowTierModal] = useState(false);
  const [modelResult, setModelResult] = useState<ModelAnalysisResult | null>(null);
  // BYOK key: in-memory React state only (survives modal close; cleared by
  // refresh or Purge). Never persisted anywhere.
  const [byokKey, setByokKey] = useState('');
  const [activeEvidenceCategory, setActiveEvidenceCategory] = useState<string | null>(null);
  // Progressive disclosure: the first screen is the synthesized story; the
  // detailed receipts (traits, PII, YouTube, maps, advertisers, search log)
  // stay collapsed until asked for — the stranger test found the full dump
  // "too much to digest".
  const [detailExpanded, setDetailExpanded] = useState(false);
  const [proofSignal, setProofSignal] = useState(0);
  // v5.0 §3: precise-home reveal is GATED — hidden until the user asks, and
  // dismissible. Precise location is inferred PII; it's shown calmly, on demand,
  // never as a headline.
  const [showPreciseHome, setShowPreciseHome] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const processSingleFile = async (file: File, onProgress?: (label: string) => void): Promise<ArchiveItem> => {
    const arrayBuffer = await file.arrayBuffer();
    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./zip.worker.ts', import.meta.url), { type: 'module' });
      worker.postMessage(arrayBuffer, [arrayBuffer]);

      worker.onmessage = (e: MessageEvent<{ success?: boolean; source?: Source; result?: ExportParseResult; error?: string; progress?: string }>) => {
        if (e.data.progress) {
          if (onProgress) onProgress(e.data.progress);
          return;
        }
        if (e.data.success && e.data.result && e.data.source) {
          const item: ArchiveItem = {
            id: Math.random().toString(36).substring(2, 9),
            filename: file.name,
            size: file.size,
            source: e.data.source,
            result: e.data.result
          };
          worker.terminate();
          resolve(item);
        } else {
          worker.terminate();
          reject(new Error(e.data.error || `Failed to analyze ${file.name}`));
        }
      };

      worker.onerror = (evt: ErrorEvent) => {
        worker.terminate();
        reject(new Error(`Worker error while unpacking ${file.name}: ${evt.message}`));
      };
    });
  };

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter(f => f.name.endsWith('.zip'));
    if (files.length === 0) {
      setError('Please select valid .zip export archives from Instagram, Facebook, or Google Takeout.');
      return;
    }

    setParsing(true);
    setError(null);
    setParsingStatus(`Unpacking and parsing ${files.length} archive${files.length > 1 ? 's' : ''}...`);

    const newItems: ArchiveItem[] = [];
    let lastError: string | null = null;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const prefix = `[${i + 1}/${files.length}] ${file.name}`;
      // 1GB+ archives parse fine (validated on a real 1.35GB Takeout) but
      // take a couple of minutes — say so instead of an anonymous spinner.
      const sizeNote = file.size > 300 * 1024 * 1024
        ? ' Large archive — this can take a couple of minutes. Everything stays on this device.'
        : '';
      setParsingStatus(`${prefix}: reading file…${sizeNote}`);
      try {
        const item = await processSingleFile(file, label => setParsingStatus(`${prefix}: ${label}${sizeNote}`));
        newItems.push(item);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`Error analyzing ${file.name}:`, err);
        lastError = `Failed to analyze ${file.name}: ${msg}`;
      }
    }

    setParsing(false);
    setParsingStatus('');

    if (newItems.length > 0) {
      setArchives(prev => {
        const existingNames = new Set(prev.map(p => p.filename));
        const filteredNew = newItems.filter(n => !existingNames.has(n.filename));
        return [...prev, ...filteredNew];
      });
    }

    if (lastError && newItems.length === 0) {
      setError(lastError);
    }
  };

  const removeArchive = (id: string) => {
    setArchives(prev => prev.filter(a => a.id !== id));
  };

  const clearAllArchives = () => {
    setArchives([]);
  };

  const activeSources = new Set<Source>(archives.map(a => a.source));
  const hasMeta = activeSources.has('meta');
  const hasGoogle = activeSources.has('google');

  // Aggregated data containers
  let metaAdvertisers: ReturnType<typeof dedupe> = [];
  let metaBusinesses: ReturnType<typeof dedupe> = [];
  let metaInferences: { label: string; kind: string }[] = [];
  let metaLocations: string[] = [];

  let googleLocationState: 'ready' | 'on-device' | 'absent' = 'absent';
  let googleLocations: { name?: string; lat: number; lng: number; ts: string }[] = [];
  let googleSearchQueries: string[] = [];
  let googleAdsSeen: string[] = [];
  let googleAdInteractions = 0;
  let googleInferences: Inference[] = [];
  let googleTermIntents: TermIntent[] = [];
  let googleYtInsights: YouTubeInsightsResult = {
    totalWatched: 0, recentWatched: 0, watchedCount: 0, listenedCount: 0,
    watched: [], listened: [], allTimeWatched: [], allTimeListened: []
  };
  let googlePersonaText: string | null = null;
  let googlePii: Record<string, string[]> = { email: [], address: [], tracking: [], longnum: [], phone: [] };
  let googleTopPlaces: MapsPlacesResult = { travel: [], home: [] };
  let googleActs: Act[] = [];

  for (const item of archives) {
    if (item.source === 'meta') {
      const meta = item.result as MetaParsedResult;
      metaAdvertisers = [...metaAdvertisers, ...meta.advertisers];
      metaBusinesses = [...metaBusinesses, ...meta.businesses];
      metaLocations = [...metaLocations, ...meta.locationsOfInterest];
      if (meta.inferences) {
        meta.inferences.forEach(i => {
          metaInferences.push({ label: splitFieldSoup(i.display), kind: i.kind });
        });
      }
    } else if (item.source === 'google') {
      const google = item.result as GoogleParsedResult;
      googleLocationState = google.locationState;
      googleLocations = [...googleLocations, ...google.locations];
      googleSearchQueries = [...googleSearchQueries, ...google.searchQueries];
      googleAdsSeen = [...googleAdsSeen, ...google.adsSeen];
      googleAdInteractions += google.adInteractionsCount;
      if (google.inferences) googleInferences = [...googleInferences, ...google.inferences];
      if (google.termIntents) googleTermIntents = [...googleTermIntents, ...google.termIntents];
      if (google.ytInsights) googleYtInsights = google.ytInsights;
      if (google.persona) googlePersonaText = google.persona;
      if (google.acts) googleActs = [...googleActs, ...google.acts];
      if (google.piiData) {
        Object.entries(google.piiData).forEach(([k, v]) => {
          googlePii[k] = [...(googlePii[k] || []), ...v];
        });
      }
      if (google.topMapsPlaces) {
        googleTopPlaces.travel = [...googleTopPlaces.travel, ...(google.topMapsPlaces.travel || [])];
        googleTopPlaces.home = [...googleTopPlaces.home, ...(google.topMapsPlaces.home || [])];
      }
    }
  }

  // Global search: one query filters every section's list. An empty query
  // passes everything through untouched.
  const searchQ = searchQuery.trim().toLowerCase();
  const matchesSearch = (s: string) => !searchQ || s.toLowerCase().includes(searchQ);
  // A search would find nothing while the detail is collapsed, so any query
  // auto-opens the breakdown.
  const showDetail = detailExpanded || !!searchQ;

  const filterItems = (list: string[]) => list.filter(matchesSearch);

  const filterTuples = <T,>(list: [string, T][]) => list.filter(([label]) => matchesSearch(label));

  const intentMatchesSearch = (intent: TermIntent) =>
    !searchQ ||
    matchesSearch(intent.term) ||
    (intent.memberTerms ?? []).some(matchesSearch) ||
    intent.evidence.some(e => matchesSearch(e.text));

  const inferenceMatchesSearch = (inf: { label: string; evidence: { text: string }[] }) =>
    !searchQ || matchesSearch(inf.label) || inf.evidence.some(e => matchesSearch(e.text));

  // Refine Meta Telemetry
  const dedupedMetaAdvertisers = dedupe(metaAdvertisers.map(a => a.display));
  const featuredShowcaseAdvertisers = showcase(dedupedMetaAdvertisers);
  const conflictsMap = findConflicts(metaInferences);
  const conflictSlots = new Set(Object.keys(conflictsMap));

  let heroInferences = metaInferences.filter(
    i => DEMOGRAPHIC_KINDS.has(i.kind) && !conflictSlots.has(i.kind)
  );

  const travelChips = heroInferences.filter(i => i.kind === 'travel');
  if (travelChips.length > 1) {
    const bestTravel = travelChips.find(t => /international/i.test(t.label)) || travelChips[0];
    heroInferences = heroInferences.filter(i => i.kind !== 'travel' || i.label === bestTravel.label);
  }

  const inMarket = metaInferences.filter(i => i.kind === 'in_market').map(i => i.label);
  const locationRank = rankLocations(metaLocations);
  const metaPersonaText = hasMeta ? buildPersona(metaInferences, locationRank.homeLocation, metaInferences.length, inMarket, archives.length) : null;

  const totalPiiItems = Object.values(googlePii).reduce((sum, arr) => sum + arr.length, 0);

  // Fused Profile Result
  const fusedResult = hasMeta && hasGoogle ? fuse(metaPersonaText, googleInferences, googleTermIntents) : null;

  // Split headline vs minor intents
  const headlineIntents = googleTermIntents.filter(intent => isHeadlineWorthy(intent, !!intent.isTrip) && intentMatchesSearch(intent));
  const minorIntents = googleTermIntents.filter(intent => !isHeadlineWorthy(intent, !!intent.isTrip) && intentMatchesSearch(intent));

  // v5.0 §1 — the narrative hero. Built from the synthesized layer, omitting
  // any slot without a specific, evidence-backed value (anti-horoscope rule).
  const interests = googleInferences.filter(i => !i.sensitive).map(i => i.label);
  // Just the city for the "{metro}-area foodie" phrasing — locality labels are
  // now "Dallas, TX", and "Dallas, TX-area" reads awkwardly.
  const homeMetro = googleTopPlaces.home[0]?.[0]?.split(',')[0];
  // v5.0 §3 — derive the sharpest home signal (address > suburb) from the user's
  // OWN export, for the gated coarse→precise reveal below. metroLabel is left
  // null so the highest-activity home place reads as the precise centre. This is
  // inferred PII: its exclusions feed the payload guard (Tier-1/local-only,
  // always) and it is never sent anywhere.
  const derivedHome = deriveHome({
    addresses: googlePii.address,
    homePlaces: googleTopPlaces.home,
    travelPlaces: googleTopPlaces.travel.map(([p]) => p),
    metroLabel: null,
  });
  const homeExclusions = derivedHome?.exclusions ?? [];
  const travelsOften = googleInferences.some(i => /travel/i.test(i.label)) || heroInferences.some(i => i.kind === 'travel');
  const demographics: string[] = [];
  if (hasMeta) {
    const edu = heroInferences.find(i => i.kind === 'education');
    const inc = heroInferences.find(i => i.kind === 'income');
    const rel = heroInferences.find(i => i.kind === 'relationship');
    if (edu) demographics.push('college-educated');
    if (inc) demographics.push(/top 25/.test(inc.label) ? 'upper-middle income' : 'a specific income bracket');
    if (rel) { const m = rel.label.match(/single|married|in a relationship|divorced/i); if (m) demographics.push(m[0].toLowerCase()); }
  }
  const tier1Segments = buildNarrative({
    // Widen past the top few so a distinct non-trip plan (e.g. car shopping,
    // often ranked below the trips and habits) still reaches the narrative's
    // distinct-facet slot (v5.0 §1). buildNarrative only consumes a lead, a
    // second trip, one distinct plan, and one habit — extra intents are ignored.
    topIntents: googleTermIntents.filter(i => isHeadlineWorthy(i, !!i.isTrip)).slice(0, 8),
    interests,
    homeMetro,
    travelsOften,
    demographics,
    piiCount: totalPiiItems,
    advertiserCount: hasMeta ? dedupedMetaAdvertisers.length : 0,
    // The most personal-feeling advertiser names (a therapy practice, a
    // photographer) — names land harder than the abstract count. Display only.
    advertiserNames: hasMeta ? pickPersonalAdvertisers(dedupedMetaAdvertisers.map(a => a.display)) : [],
  });
  // Prefer the model-WRITTEN narrative when a Tier-3 run produced one (v5.0 §3);
  // fall back to the deterministic Tier-1 template otherwise.
  const modelSegments = (modelResult?.narrative && modelResult.narrativeSpans)
    ? modelNarrativeToSegments(modelResult.narrative, modelResult.narrativeSpans)
    : null;
  const narrativeSegments = modelSegments && modelSegments.length > 0 ? modelSegments : tier1Segments;
  const showNarrative = (hasGoogle && hasNarrative(tier1Segments)) || !!modelSegments;

  // Tapping a narrative span opens the detail (if needed) and scrolls its
  // section into view with a brief highlight.
  const handleSpanClick = (target: string) => {
    setDetailExpanded(true);
    if (target === 'section-privacy') setProofSignal(s => s + 1); // open the CSP proof
    setTimeout(() => {
      const el = document.getElementById(target);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 1600);
    }, 60);
  };

  // Opens the inline phone-listening verdict and scrolls to it.
  const openPhone = () => {
    setShowPhoneModal(true);
    setTimeout(() => document.getElementById('section-phone')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  };

  // Opens the gated coarse→precise home reveal from the promoted strip up top.
  const openPreciseHome = () => {
    setDetailExpanded(true);
    setShowPreciseHome(true);
    setTimeout(() => {
      const el = document.getElementById('section-precise-home');
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 1600);
    }, 80);
  };

  const handleShareSnapshot = () => {
    let text = '';
    if (metaPersonaText) {
      text = `MY UNIFIED ADVERTISER PERSONA SNAPSHOT:\n\n` +
        `"${metaPersonaText}"\n\n` +
        `• Fused Data Across ${archives.length} Archive${archives.length > 1 ? 's' : ''}\n` +
        (hasMeta ? `• ${dedupedMetaAdvertisers.length} Advertisers Uploaded My Contact Info\n` : '') +
        `\nWorked out entirely on my own device — nothing uploaded. (Not Listening · notlistening.app)`;
    }

    if (text) {
      navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    }
  };

  const maskItem = (str: string) => {
    if (str.includes('@')) {
      const parts = str.split('@');
      return `${parts[0][0]}••••@${parts[1]}`;
    }
    if (str.length > 6) {
      return `${str.substring(0, 3)}••••${str.substring(str.length - 2)}`;
    }
    return '••••••••';
  };

  const ytWatchedList = filterTuples(showAllTimeYt ? googleYtInsights.allTimeWatched : googleYtInsights.watched);
  const ytListenedList = filterTuples(showAllTimeYt ? googleYtInsights.allTimeListened : googleYtInsights.listened);

  return (
    <div className="card card--primary">
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
        <FolderArchive color="var(--accent)" size={24} />
        <h2 style={{ fontSize: '1.35rem' }}>Analyze Your Google or Meta Export</h2>
      </div>
      <p style={{ color: 'var(--text-muted)', marginBottom: '1.5rem', maxWidth: '62ch', lineHeight: 1.55 }}>
        Drop one or more Instagram, Facebook, or Google Takeout <code>.zip</code> archives below. Everything is read and cross-referenced <strong style={{ color: 'var(--text)', fontWeight: 500 }}>right here on your device</strong> — nothing is uploaded.
      </p>

      {/* Drop Zone */}
      <div
        className="drop-zone"
        onClick={parsing ? undefined : () => fileInputRef.current?.click()}
        onDragOver={e => { if (!parsing) e.preventDefault(); }}
        onDrop={e => {
          e.preventDefault();
          if (!parsing && e.dataTransfer.files.length > 0) handleFiles(e.dataTransfer.files);
        }}
        style={parsing ? { cursor: 'default', borderStyle: 'solid', background: 'var(--surface-1)' } : undefined}
      >
        <input
          type="file"
          ref={fileInputRef}
          accept=".zip"
          multiple
          style={{ display: 'none' }}
          onChange={e => e.target.files && e.target.files.length > 0 && handleFiles(e.target.files)}
        />

        {parsing ? (
          /* Loading — a considered state for archives that can run 1GB+/minutes.
             The wait is turned into a trust moment: nothing is uploading. */
          <div style={{ maxWidth: '380px', margin: '0 auto' }}>
            <FolderArchive size={30} color="var(--accent)" className="softpulse" style={{ margin: '0 auto 0.75rem' }} />
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem', color: 'var(--text)', letterSpacing: '0.01em', minHeight: '1.2em' }}>
              {parsingStatus || 'Reading your archive…'}
            </div>
            <div className="progress-track" style={{ margin: '0.9rem auto 0.65rem' }}><span /></div>
            <p style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              <LockIcon size={12} color="var(--identity)" /> Reading it right here in your browser — nothing is uploading.
            </p>
          </div>
        ) : (
          <>
            <FolderArchive size={34} color="var(--accent)" style={{ margin: '0 auto 0.6rem auto' }} />
            <div style={{ fontSize: '1rem', fontWeight: 600 }}>
              Click or drop your Instagram, Facebook, or Google Takeout <code>.zip</code>
            </div>
            <p style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--text-faint)', marginTop: '0.4rem' }}>
              multiple archives ok · nothing leaves your browser
            </p>
          </>
        )}
      </div>

      {error && (
        <div style={{ marginTop: '1rem', display: 'flex', gap: '0.7rem', background: 'rgba(224, 138, 128, 0.06)', border: '1px solid rgba(224, 138, 128, 0.3)', borderRadius: '10px', padding: '0.9rem 1.1rem' }}>
          <AlertTriangle size={18} color="var(--exposure)" style={{ flexShrink: 0, marginTop: '0.1rem' }} />
          <div>
            <div style={{ color: 'var(--text)', fontWeight: 500, fontSize: '0.9rem' }}>{error}</div>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginTop: '0.3rem', lineHeight: 1.5 }}>
              Make sure it’s the <code>.zip</code> straight from Google Takeout or Meta — not unzipped, and not a different archive. New here? The step-by-step guide is just below.
            </div>
          </div>
        </div>
      )}

      {/* First-timer funnel: the biggest growth risk is "go make an export and
          come back." A guided wizard + while-you-wait re-engagement replaces the
          old terse blob (roadmap addendum §1). */}
      {archives.length === 0 && <ExportWizard />}

      {/* MULTI-ARCHIVE BADGE BAR */}
      {archives.length > 0 && (
        <div style={{
          marginTop: '1.25rem',
          background: 'var(--surface-1)',
          border: '1px solid var(--border)',
          borderRadius: '12px',
          padding: '1rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, fontSize: '0.88rem', color: 'var(--accent)' }}>
              <Layers size={16} />
              <span>Your files ({archives.length})</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.5rem' }}>
              {archives.map(a => (
                <span
                  key={a.id}
                  style={{
                    background: 'var(--surface-3)',
                    color: 'var(--text)',
                    border: '1px solid var(--border)',
                    padding: '0.25rem 0.6rem',
                    borderRadius: '6px',
                    fontSize: '0.78rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem'
                  }}
                >
                  <span>{a.filename} ({(a.size / (1024 * 1024)).toFixed(1)} MB)</span>
                  <span style={{ fontSize: '0.7rem', color: a.source === 'meta' ? 'var(--accent)' : 'var(--success)', textTransform: 'uppercase', fontWeight: 700 }}>
                    [{a.source}]
                  </span>
                  <button
                    onClick={() => removeArchive(a.id)}
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', padding: 0 }}
                    title="Remove archive"
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              className="btn btn-outline"
              onClick={() => fileInputRef.current?.click()}
              style={{ fontSize: '0.78rem', padding: '0.4rem 0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <Plus size={14} /> Add Another Archive
            </button>
            <button
              className="btn btn-outline"
              onClick={clearAllArchives}
              style={{ fontSize: '0.78rem', padding: '0.4rem 0.75rem', color: 'var(--danger)', borderColor: 'var(--surface-3)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <Trash2 size={14} /> Clear All
            </button>
          </div>
        </div>
      )}

      {/* RENDERED FINDINGS — NARRATIVE FLOW */}
      {archives.length > 0 && (
        <div style={{ marginTop: '1.75rem' }}>

          {/* 0. THE NARRATIVE HERO (v5.0 §1) — the whole first screen is a paragraph */}
          {showNarrative && (
            <NarrativeHero segments={narrativeSegments} onSpanClick={handleSpanClick} />
          )}

          {/* 0b. PROMOTED LOCATION CONTRAST (fix-patch FIX 2) — the strongest
              privacy reveal, tied to the ISP hook, surfaced up top instead of
              buried below the fold. Names the SUBURB (coarser than a block) up
              here; the exact street address stays in the gated detail. The
              derived value is inferred PII — already on the payload exclusion
              list (homeExclusions), Tier-1/local-only. */}
          {hasGoogle && derivedHome && (
            <div
              onClick={openPreciseHome}
              style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', background: 'rgba(114, 173, 214, 0.06)', border: '1px solid rgba(114, 173, 214, 0.3)', borderRadius: '12px', padding: '0.85rem 1.1rem', marginBottom: '1.25rem', cursor: 'pointer' }}
            >
              <MapPin size={20} color="var(--accent)" style={{ flexShrink: 0 }} />
              <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', margin: 0, lineHeight: 1.5 }}>
                An IP lookup can only guess a point on a map.{' '}
                <strong style={{ color: 'var(--text)' }}>
                  Your own data knows your routine — the places your week actually orbits{derivedHome.precision === 'address' ? ', down to the street' : ''}.
                </strong>{' '}
                <span style={{ color: 'var(--accent)', fontWeight: 600, whiteSpace: 'nowrap' }}>See it →</span>
              </p>
            </div>
          )}

          {/* 1. SUMMARY HERO — fallback only when there's no narrative (e.g.
              Meta-only, no active intents). The narrative subsumes it. */}
          {!showNarrative && (
            <SummaryHero
              archiveCount={archives.length}
              totalIdentifiers={totalPiiItems}
              advertiserCount={dedupedMetaAdvertisers.length}
              inferredTraitCount={googleInferences.length + metaInferences.length}
              activeIntentCount={googleTermIntents.length}
            />
          )}

          {/* Utility row — the tier-status label is gone (it didn't gate
              anything visible and read as noise); just the two useful actions. */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginBottom: '1.25rem' }}>
            <button
              className="btn btn-outline"
              onClick={() => window.print()}
              title="Renders the full report through your browser's print dialog — save as PDF, entirely locally."
              style={{ fontSize: '0.78rem', padding: '0.3rem 0.65rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
            >
              <Printer size={14} /> Export Report (PDF)
            </button>
            <button
              className="btn btn-outline"
              onClick={() => setShowTierModal(true)}
              style={{ fontSize: '0.78rem', padding: '0.3rem 0.65rem' }}
            >
              AI &amp; privacy options
            </button>
          </div>

          {/* THE AHA — the star of the whole tool. Testers reached the "wow"
              at the AI reveal, not the raw data, so it leads. */}
          <div style={{ background: 'rgba(114, 173, 214, 0.07)', border: '1px solid rgba(114, 173, 214, 0.4)', borderRadius: '12px', padding: '1.25rem 1.4rem', marginBottom: '1.5rem' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.35rem' }}>
              Start here
            </div>
            <h3 style={{ fontSize: '1.15rem', color: 'var(--text)', margin: '0 0 0.4rem' }}>
              Watch an AI figure you out from your own searches
            </h3>
            <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', margin: '0 0 1rem', maxWidth: '62ch', lineHeight: 1.5 }}>
              This is the part that lands: hand a PII-scrubbed slice of your history to an AI and watch it reconstruct your plans, your habits, and why your phone <em>feels</em> like it's listening. You read exactly what leaves before anything is sent. The detailed breakdown below is optional — this is the point.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button
                className="btn"
                onClick={openPhone}
                style={{ background: 'var(--accent)', color: 'var(--card-bg)', fontWeight: 700, fontSize: '0.9rem', padding: '0.65rem 1.25rem', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', border: 'none' }}
              >
                <MicOff size={18} />
                <span>Is My Phone Listening? Find Out →</span>
              </button>
              <button
                className="btn"
                onClick={openPhone}
                title="Opens the reviewed, PII-scrubbed prompt — you read every query before anything is copied."
                style={{ background: 'var(--surface-3)', color: 'var(--text)', border: '1px solid var(--border)', fontWeight: 700, fontSize: '0.9rem', padding: '0.65rem 1.25rem', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}
              >
                <Copy size={18} />
                <span>Copy the Scrubbed Prompt for Any AI →</span>
              </button>
            </div>
          </div>

          {/* 2. COVERAGE PROVENANCE INDICATOR */}
          <Coverage
            span="Jan 2022 – Aug 2026"
            sourceCount={archives.length}
            locationState={googleLocationState}
          />

          {/* Search bar */}
          <div style={{ position: 'relative', marginBottom: '1.5rem' }}>
            <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)' }} />
            <input
              type="text"
              placeholder="Search inferences, brands, locations, or topics..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                background: 'var(--card-bg)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                padding: '0.6rem 0.75rem 0.6rem 2.25rem',
                color: 'var(--text)',
                fontSize: '0.85rem',
                outline: 'none'
              }}
            />
          </div>

          {/* 3. TIER 3 MODEL ANALYSIS RESULT CARD (IF ACTIVE) */}
          {modelResult && (
            <div style={{
              background: 'rgba(2, 132, 199, 0.07)',
              border: '1px solid rgba(114, 173, 214, 0.5)',
              borderRadius: '12px',
              padding: '1.5rem',
              marginBottom: '1.5rem',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--accent)', fontWeight: 700, fontSize: '0.95rem', textTransform: 'uppercase' }}>
                  <Zap size={18} />
                  <span>Integrated Tier 3 Model Reasoning Analysis</span>
                </div>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  Confidence: {modelResult.confidence}
                </span>
              </div>

              {!!modelResult.safetyRedactions && modelResult.safetyRedactions > 0 && (
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: '0 0 0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <ShieldCheck size={14} color="var(--identity)" />
                  {modelResult.safetyRedactions} model {modelResult.safetyRedactions === 1 ? 'statement was' : 'statements were'} withheld for touching a sensitive topic — the tool won't assert things about your health, finances, beliefs, or relationships.
                </p>
              )}

              <p style={{ fontSize: '1.15rem', lineHeight: '1.6', fontWeight: 600, color: 'var(--text)', marginBottom: '1rem' }}>
                "{modelResult.persona}"
              </p>

              {modelResult.hiddenInferences.length > 0 && (
                <div style={{ background: 'var(--surface-1)', padding: '0.85rem', borderRadius: '8px', border: '1px solid var(--border)', marginBottom: '1rem' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--accent)', textTransform: 'uppercase', marginBottom: '0.4rem' }}>
                    Model-Discovered Cross-Signal Inferences:
                  </div>
                  {modelResult.hiddenInferences.map((inf, i) => (
                    <div key={i} style={{ fontSize: '0.83rem', color: 'var(--text)', marginBottom: '0.25rem' }}>
                      • {inf}
                    </div>
                  ))}
                </div>
              )}

              {modelResult.intents.length > 0 && (
                <div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--accent)', textTransform: 'uppercase', marginBottom: '0.5rem' }}>
                    🎯 Model-Clustered Active Intents ({modelResult.intents.length}):
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '0.75rem' }}>
                    {modelResult.intents.map((mi, i) => (
                      <div key={i} style={{ background: 'var(--surface-1)', border: '1px solid var(--border)', borderRadius: '8px', padding: '0.85rem' }}>
                        <strong style={{ fontSize: '0.95rem', color: 'var(--text)', display: 'block', marginBottom: '0.2rem' }}>
                          {mi.label}
                        </strong>
                        <div style={{ fontSize: '0.78rem', color: 'var(--accent)', fontWeight: 600, marginBottom: '0.3rem' }}>
                          Stage: {mi.stage}
                        </div>
                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0.2rem 0' }}>
                          <strong>Prediction:</strong> {mi.prediction}
                        </p>
                        <p style={{ fontSize: '0.78rem', color: 'var(--intent)', margin: 0 }}>
                          <strong>Predicted Ads:</strong> {mi.adsToExpect.join(', ')}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 4. RIGHT NOW INTENTS (HEADLINE CARDS + MINOR COLLAPSED LINE) */}
          {hasGoogle && googleTermIntents.length > 0 && (
            <div id="section-intents" style={{
              padding: 0,
              marginBottom: '2.5rem',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', fontWeight: 600, fontSize: '0.72rem', letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: '1rem' }}>
                <Flame size={14} color="var(--intent)" />
                <span>Right now — what you’re actively planning · {headlineIntents.length} intents</span>
              </div>

              {/* HEADLINE CARDS */}
              {headlineIntents.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(320px, 100%), 1fr))', gap: '0.85rem' }}>
                  {headlineIntents.map((intent, idx) => (
                    <div key={idx} style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '10px', padding: '1.1rem 1.15rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem', marginBottom: '0.5rem' }}>
                        <strong style={{ fontFamily: 'var(--font-display)', fontWeight: 560, fontSize: '1.1rem', color: 'var(--text)' }}>
                          {displayTitle(intent.term)}
                        </strong>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.62rem', background: 'rgba(230, 168, 92, 0.13)', color: 'var(--intent)', padding: '0.2rem 0.5rem', borderRadius: '999px', fontWeight: 600, textTransform: 'lowercase', whiteSpace: 'nowrap', letterSpacing: '0.02em' }}>
                          {confidencePhrase(intent)}
                        </span>
                      </div>

                      <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', margin: '0.3rem 0 0.6rem', lineHeight: 1.5 }}>
                        <span style={{ color: 'var(--text)' }}>{intent.kind ? `Looks like you’re ${intent.kind}.` : `Active research on “${displayTitle(intent.term)}”.`}</span>{' '}
                        {intent.recentCount} searches across {intent.recentDays} days this month{intent.novel ? ' · never before' : ''}
                      </p>

                      {intent.memberTerms && intent.memberTerms.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', margin: '0.4rem 0' }}>
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.64rem', color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.08em', alignSelf: 'center' }}>Evidence</span>
                          {intent.memberTerms.slice(0, 4).map((sub, i) => (
                            <span key={i} className="tag" style={{ background: 'var(--surface-3)', color: 'var(--intent)', fontSize: '0.7rem', border: '1px solid rgba(230, 168, 92, 0.2)' }}>
                              {displayTitle(sub)}
                            </span>
                          ))}
                        </div>
                      )}

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.5rem' }}>
                        {intent.evidence.slice(0, 3).map((ev, i) => (
                          <span key={i} className="tag" style={{ fontFamily: 'var(--font-mono)', background: 'var(--surface-1)', color: 'var(--text-muted)', fontSize: '0.68rem', border: '1px solid var(--border)' }}>
                            [{ev.source}{formatDateBadge(ev.time) ? ` · ${formatDateBadge(ev.time)}` : ''}] {ev.text}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* MINOR COLLAPSED RECENT ACTIVITY LINE */}
              {minorIntents.length > 0 && (
                <div style={{ marginTop: '0.85rem', background: 'var(--surface-1)', padding: '0.65rem 0.85rem', borderRadius: '6px', border: '1px solid var(--border)', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  <strong style={{ color: 'var(--text-muted)' }}>Also active recently: </strong>
                  {minorIntents.map((item, idx) => (
                    <span key={idx}>
                      <strong style={{ color: 'var(--text)' }}>{displayTitle(item.term)}</strong> ({item.recentCount} queries){idx < minorIntents.length - 1 ? ' · ' : ''}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* THE PHONE-LISTENING VERDICT — inline, below the intents it explains
              (v5.0 §6/§7). Its own stage, not wedged into the top flow. */}
          {showPhoneModal && (
            <PhoneListeningModal
              synth={{
                acts: googleActs,
                personaText: googlePersonaText || metaPersonaText,
                intents: googleTermIntents,
                inferences: [...googleInferences, ...heroInferences.map(i => ({ label: i.label, count: 10, sensitive: false, bySource: {}, matchedHits: [], evidence: [] }))],
                youtube: googleYtInsights.watched.map(([ch]) => ch),
                music: googleYtInsights.listened.map(([artist]) => artist),
                looseSignals: googleSearchQueries
                  .filter(q => !googleTermIntents.some(i => i.evidence.some(ev => ev.text.toLowerCase().includes(q.toLowerCase()))))
                  .slice(0, 12)
              }}
              onClose={() => setShowPhoneModal(false)}
            />
          )}

          {/* PROGRESSIVE DISCLOSURE (v5.0 §1) — only the intents stay open; the
              full profile, traits, and receipts collapse until asked for. */}
          <button
            onClick={() => setDetailExpanded(v => !v)}
            className="btn btn-outline"
            aria-expanded={showDetail}
            style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', fontWeight: 700, fontSize: '0.9rem', padding: '0.75rem', marginBottom: '1.5rem' }}
          >
            {showDetail
              ? <>Hide the full breakdown <ChevronUp size={16} /></>
              : <>See the full breakdown — your profile, traits, places &amp; receipts <ChevronDown size={16} /></>}
          </button>

          {showDetail && (<>
          {/* 4. CROSS-SOURCE FUSED PERSONA */}
          {fusedResult && (
            <div id="section-persona" style={{
              background: 'rgba(131, 190, 151, 0.05)',
              border: '1px solid rgba(131, 190, 151, 0.22)',
              borderRadius: '12px',
              padding: '1.75rem 1.9rem',
              marginBottom: '2rem',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontFamily: 'var(--font-mono)', color: 'var(--identity)', fontWeight: 600, fontSize: '0.72rem', letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: '1rem' }}>
                <Merge size={14} />
                <span>Unified profile · Meta demographics + Google behavior</span>
              </div>
              <p style={{ fontFamily: 'var(--font-display)', fontOpticalSizing: 'auto' as React.CSSProperties['fontOpticalSizing'], fontSize: '1.2rem', lineHeight: 1.5, fontWeight: 420, color: 'var(--text)', maxWidth: '42rem', margin: 0 }}>
                “{fusedResult.unifiedPersona}”
              </p>

              {fusedResult.corroborations.length > 0 && (
                <div style={{ marginTop: '1.1rem', background: 'var(--surface-1)', padding: '0.85rem', borderRadius: '8px', border: '1px solid var(--border)' }}>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.66rem', fontWeight: 600, color: 'var(--identity)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '0.5rem' }}>
                    ✅ Cross-Confirmed Traits ({fusedResult.corroborations.length}):
                  </div>
                  {fusedResult.corroborations.map((c, i) => (
                    <div key={i} style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                      • <strong>{c.trait}</strong> — <span style={{ color: 'var(--text-muted)' }}>{c.metaProof}</span> corroborates <span style={{ color: 'var(--text-muted)' }}>{c.googleProof}</span>.
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 5. GOOGLE BEHAVIORAL PERSONA (IF NO FUSION) */}
          {hasGoogle && !hasMeta && googlePersonaText && (
            <div id="section-persona" style={{
              background: 'rgba(131, 190, 151, 0.06)',
              border: '1px solid rgba(131, 190, 151, 0.4)',
              borderRadius: '12px',
              padding: '1.5rem',
              marginBottom: '1.5rem',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--identity)', fontWeight: 700, fontSize: '0.95rem', letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: '0.75rem' }}>
                <Sparkles size={18} />
                <span>Behavioral Profile Persona (Google Activity Inference)</span>
              </div>
              <p style={{ fontSize: '1.15rem', lineHeight: '1.6', fontWeight: 600, color: 'var(--text)' }}>
                "{googlePersonaText}"
              </p>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.75rem' }}>
                Built in your browser from your own export. These are inferences a profiler could draw — not facts Google stated.
              </p>
            </div>
          )}

          {/* 6. META PERSONA (IF NO GOOGLE) */}
          {hasMeta && !hasGoogle && metaPersonaText && canPopulate('meta', 'persona') && (
            <div style={{
              background: 'rgba(114, 173, 214, 0.06)',
              border: '1px solid rgba(114, 173, 214, 0.4)',
              borderRadius: '12px',
              padding: '1.5rem',
              marginBottom: '1.5rem',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--accent)', fontWeight: 700, fontSize: '0.95rem', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                  <Sparkles size={18} />
                  <span>Your Advertiser Persona (Meta)</span>
                </div>
                <button
                  className="btn"
                  onClick={handleShareSnapshot}
                  style={{
                    background: copied ? 'var(--success)' : 'var(--accent)',
                    color: 'var(--card-bg)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    padding: '0.5rem 1rem'
                  }}
                >
                  {copied ? <Check size={16} /> : <Share2 size={16} />}
                  {copied ? 'Persona Copied!' : 'Copy Persona Card'}
                </button>
              </div>
              <p style={{ fontSize: '1.15rem', lineHeight: '1.6', fontWeight: 600, color: 'var(--text)' }}>
                "{metaPersonaText}"
              </p>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.75rem' }}>
                Built entirely in your browser from your own export. Nothing was sent anywhere.
              </p>
            </div>
          )}

          {/* 7. EVIDENCE-BACKED SELF-INFERENCES (13 TRAITS) */}
          {hasGoogle && googleInferences.length > 0 && (
            <div id="section-traits" style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '12px', padding: '1.25rem', marginBottom: '1.5rem' }}>
              <div style={{ marginBottom: '0.75rem' }}>
                <strong style={{ fontSize: '1rem', color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <UserCheck size={18} /> What Your Activity Says You’re Into ({googleInferences.filter(inferenceMatchesSearch).length})
                </strong>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                  Determined by local keyword analysis over your search, video, and map activity. Click "Show Receipts" to view exact evidence sorted newest-first.
                </p>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))', gap: '0.75rem' }}>
                {googleInferences.filter(inferenceMatchesSearch).map((inf, i) => (
                  <div key={i} style={{ background: 'var(--surface-1)', border: '1px solid var(--border)', borderRadius: '8px', padding: '0.85rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                      <strong style={{ fontSize: '0.88rem', color: inf.sensitive ? 'var(--exposure)' : 'var(--text)' }}>
                        {inf.label}
                      </strong>
                      <span style={{ fontSize: '0.75rem', background: 'var(--surface-3)', color: 'var(--accent)', padding: '0.15rem 0.4rem', borderRadius: '4px', fontWeight: 700 }}>
                        {inf.count} hits
                      </span>
                    </div>
                    <button
                      className="btn btn-outline"
                      onClick={() => setActiveEvidenceCategory(activeEvidenceCategory === inf.label ? null : inf.label)}
                      style={{ fontSize: '0.72rem', padding: '0.25rem 0.5rem', width: '100%', marginTop: '0.4rem', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.3rem' }}
                    >
                      <FileText size={12} />
                      {activeEvidenceCategory === inf.label ? 'Hide Receipts' : 'Show Receipts'}
                    </button>

                    {activeEvidenceCategory === inf.label && (
                      <div style={{ marginTop: '0.6rem', background: '#000000', padding: '0.5rem', borderRadius: '6px', fontSize: '0.75rem', border: '1px solid var(--border)' }}>
                        <div style={{ fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.3rem' }}>Receipts Evidence (Newest First):</div>
                        {inf.evidence.map((ev, idx) => (
                          <div key={idx} style={{ color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
                            • <span style={{ color: 'var(--accent)' }}>[{ev.source}{formatDateBadge(ev.time) ? ` · ${formatDateBadge(ev.time)}` : ''}]</span> {ev.text}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 8. LOCAL PII PRIVACY CALLOUT */}
          {hasGoogle && totalPiiItems > 0 && (
            <div id="section-pii" style={{
              background: 'rgba(114, 173, 214, 0.08)',
              border: '1px solid rgba(114, 173, 214, 0.3)',
              borderRadius: '12px',
              padding: '1.25rem',
              marginBottom: '1.5rem'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--accent)', fontWeight: 700, fontSize: '0.95rem' }}>
                  <ShieldCheck size={18} />
                  <span>Personal Details Sitting in Your History ({totalPiiItems.toLocaleString()} found)</span>
                </div>
                <button
                  className="btn btn-outline"
                  onClick={() => setShowPiiDetails(!showPiiDetails)}
                  style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                >
                  <Eye size={12} /> {showPiiDetails ? 'Mask Identifiers' : 'Unmask Local PII'}
                </button>
              </div>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
                Your search history contains <strong>{googlePii.email?.length || 0} email addresses</strong>, <strong>{googlePii.address?.length || 0} street addresses</strong>, and <strong>{(googlePii.tracking?.length || 0) + (googlePii.longnum?.length || 0)} tracking/order numbers</strong>. Every single one stayed on your machine — zero data was uploaded anywhere.
              </p>

              {showPiiDetails && (
                <div style={{ marginTop: '0.85rem', background: 'var(--surface-1)', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border)', maxHeight: '200px', overflowY: 'auto' }}>
                  {Object.entries(googlePii).map(([kind, items]) => items.length > 0 && (
                    <div key={kind} style={{ marginBottom: '0.5rem' }}>
                      <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--accent)', textTransform: 'uppercase' }}>{kind}s ({items.length}):</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginTop: '0.25rem' }}>
                        {items.slice(0, 15).map((item, idx) => (
                          <span key={idx} className="tag" style={{ fontSize: '0.75rem' }}>
                            {showPiiDetails ? item : maskItem(item)}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 9. YOUTUBE INSIGHTS (SEPARATE WATCHED VIDEOS VS LISTENED MUSIC) */}
          {hasGoogle && googleYtInsights.totalWatched > 0 && (
            <div style={{ background: 'var(--card-bg)', border: '1px solid var(--danger)', borderRadius: '12px', padding: '1.25rem', marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--exposure)', fontWeight: 700, fontSize: '0.95rem' }}>
                  <Tv size={18} />
                  <span>What You’ve Been Watching ({showAllTimeYt ? 'All-Time' : 'Last 90 Days'})</span>
                </div>
                <button
                  className="btn btn-outline"
                  onClick={() => setShowAllTimeYt(!showAllTimeYt)}
                  style={{ fontSize: '0.75rem', padding: '0.3rem 0.65rem' }}
                >
                  {showAllTimeYt ? 'Show Last 90 Days' : 'Show All-Time Channels'}
                </button>
              </div>

              {/* 🎬 WATCHED VIDEOS */}
              <div style={{ marginBottom: '1rem' }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.4rem' }}>
                  <Tv size={14} /> What You've Watched Lately ({ytWatchedList.length} Top Video Channels)
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                  {ytWatchedList.map(([ch, count], i) => (
                    <span key={i} className="tag" style={{ background: 'var(--surface-3)', color: 'var(--text-muted)', border: '1px solid var(--border)', padding: '0.3rem 0.65rem' }}>
                      {ch} <strong style={{ color: 'var(--text)' }}>({count})</strong>
                    </span>
                  ))}
                </div>
              </div>

              {/* 🎵 LISTENED MUSIC */}
              {ytListenedList.length > 0 && (
                <div style={{ borderTop: '1px solid rgba(224, 138, 128, 0.3)', paddingTop: '0.75rem' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.4rem' }}>
                    <Music size={14} /> What You've Listened To Lately ({ytListenedList.length} Top Music Artists)
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                    {ytListenedList.map(([artist, count], i) => (
                      <span key={i} className="tag" style={{ background: 'var(--surface-3)', color: 'var(--text-muted)', border: '1px solid var(--border)', padding: '0.3rem 0.65rem' }}>
                        {artist} <strong style={{ color: 'var(--text)' }}>({count})</strong>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 10. TEMPORAL INTEREST TRENDS VIEW */}
          {hasGoogle && googleInferences.length > 0 && (
            <TemporalView inferences={googleInferences} />
          )}

          {/* 11. MAPS TRAVEL OUTLIERS VS HOME METRO */}
          {hasGoogle && (googleTopPlaces.travel.length > 0 || googleTopPlaces.home.length > 0) && (
            <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '12px', padding: '1.25rem', marginBottom: '1.5rem' }}>
              <div style={{ marginBottom: '0.75rem' }}>
                <strong style={{ fontSize: '0.95rem', color: 'var(--identity)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Compass size={18} /> Places You Looked Up Away From Home
                </strong>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                  Specific searched destinations and directions away from your home metro.
                </p>
              </div>

              {googleTopPlaces.travel.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.85rem' }}>
                  {filterItems(googleTopPlaces.travel.map(([p]) => p)).map((place, i) => (
                    <span key={i} className="tag" style={{ background: 'var(--surface-3)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
                      {place}
                    </span>
                  ))}
                </div>
              )}

              {googleTopPlaces.home.length > 0 && (
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.65rem', marginTop: '0.5rem' }}>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>Around your home area: </span>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    {filterTuples(googleTopPlaces.home).slice(0, 8).map(([p]) => p).join(' · ')}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* 11b. COARSE→PRECISE HOME (v5.0 §3) — gated, calm, dismissible.
              Precise location is inferred PII: shown on demand only, never a
              headline, and its tokens are already excluded from every payload. */}
          {hasGoogle && derivedHome && (
            <div id="section-precise-home" style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '12px', padding: '1.25rem', marginBottom: '1.5rem' }}>
              {!showPreciseHome ? (
                <button
                  onClick={() => setShowPreciseHome(true)}
                  className="btn btn-outline"
                  style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', fontSize: '0.85rem' }}
                >
                  <MapPin size={15} />
                  How precisely does your own data place you?
                </button>
              ) : (
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontFamily: 'var(--font-mono)', color: 'var(--identity)', fontWeight: 600, fontSize: '0.72rem', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: '0.75rem' }}>
                    <MapPin size={14} /> An IP guesses a point. Your data knows your routine.
                  </div>
                  <p style={{ fontSize: '0.86rem', color: 'var(--text)', lineHeight: 1.6, margin: '0 0 0.75rem', maxWidth: '62ch' }}>
                    The IP lookup up top makes a one-time guess at roughly where you are. Your export doesn’t guess — it holds your <strong>pattern of life</strong>: where you orbit week after week, which no IP lookup can ever see.
                  </p>
                  {/* The routine — the part an IP lookup can never produce */}
                  {googleTopPlaces.home.length > 1 && (
                    <div style={{ background: 'var(--surface-1)', border: '1px solid var(--border)', borderRadius: '8px', padding: '0.75rem 0.9rem', margin: '0 0 0.6rem' }}>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.64rem', color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '0.35rem' }}>Your weekly orbit, by lookup count</div>
                      <div style={{ fontSize: '0.85rem', color: 'var(--text)' }}>
                        {googleTopPlaces.home.slice(0, 5).map(([p, n]) => `${p.split(',')[0]} ×${n}`).join(' · ')}
                      </div>
                    </div>
                  )}
                  <p style={{ fontSize: '0.85rem', color: 'var(--text)', lineHeight: 1.6, margin: '0 0 0.75rem', maxWidth: '62ch' }}>
                    {derivedHome.precision === 'address' ? (
                      <>And where an IP stops at “roughly here,” your history anchors to an exact point — <strong>{derivedHome.precise}</strong> — sharp enough to geo-target a single block.</>
                    ) : (
                      <>And where an IP stops at “roughly here,” your history centers on <strong>{derivedHome.precise}</strong> specifically{derivedHome.confidence === 'low' ? ' (a softer read, but exactly the guess an ad network would make)' : ''}.</>
                    )}
                  </p>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.6, margin: '0 0 0.75rem', maxWidth: '62ch' }}>
                    Worked out and shown only here, on your device — never uploaded, and deliberately held out of anything this tool could hand to a model. Refresh and it’s gone.
                  </p>
                  <button
                    onClick={() => setShowPreciseHome(false)}
                    className="btn btn-outline"
                    style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem' }}
                  >
                    Hide this
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 12. LOCATION STATE UX (ON-DEVICE TIMELINE NOTICE) */}
          {/* Only a full card when there's actual GPS data; a there-is-no-data
              explainer doesn't deserve section billing — slim expander instead. */}
          {hasGoogle && canPopulate('google', 'locations') && googleLocationState === 'ready' && googleLocations.length > 0 && (
            <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '12px', padding: '1.25rem', marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--identity)', fontWeight: 700, fontSize: '0.95rem', marginBottom: '0.5rem' }}>
                <MapPin size={18} />
                <span>Your Location History</span>
              </div>
              <p style={{ fontSize: '1.8rem', fontWeight: 700, color: 'var(--text)', margin: '0.4rem 0' }}>
                {googleLocations.length.toLocaleString()} <span style={{ fontSize: '0.9rem', fontWeight: 400, color: 'var(--text-muted)' }}>location points recorded</span>
              </p>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                A timeline of where you've physically been, from Google Location History.
              </p>
            </div>
          )}
          {hasGoogle && canPopulate('google', 'locations') && !(googleLocationState === 'ready' && googleLocations.length > 0) && (
            <details style={{ marginBottom: '1.5rem', background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '10px', padding: '0.7rem 1rem' }}>
              <summary style={{ cursor: 'pointer', fontSize: '0.82rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <MapPin size={14} color="var(--text-faint)" />
                {googleLocationState === 'on-device'
                  ? 'No GPS trail in this export — it’s encrypted on your phone (a good default). How to include it →'
                  : 'No GPS trail in this export — location history was off or not selected. Details →'}
              </summary>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0.6rem 0 0', lineHeight: 1.55 }}>
                {googleLocationState === 'on-device' ? (
                  <>Google moved your Timeline to encrypted storage on your device, so it isn’t in the cloud export. To include it: on your phone, open <strong style={{ color: 'var(--text)' }}>Settings → Location → Location Services → Timeline → Export Timeline Data</strong>, then drop that file here.</>
                ) : (
                  <>Either location history is turned off for your account, or it wasn’t selected when you created the Takeout. Everything else on this page works without it.</>
                )}
              </p>
            </details>
          )}

          {/* 13. META PROFILE INFERENCES */}
          {hasMeta && heroInferences.length > 0 && canPopulate('meta', 'inferences') && (
            <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '12px', padding: '1.25rem', marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <strong style={{ fontSize: '0.95rem', color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <UserCheck size={18} /> Meta Profile Inferences ({filterItems(heroInferences.map(i => i.label)).length})
                </strong>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                {filterItems(heroInferences.map(i => i.label)).map(label => (
                  <div
                    key={label}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      background: 'var(--surface-3)',
                      border: '1px solid var(--border)',
                      padding: '0.35rem 0.75rem',
                      borderRadius: '9999px',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      color: 'var(--text)'
                    }}
                  >
                    <span>{label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 14. META CONTACT-LIST ADVERTISERS */}
          {hasMeta && dedupedMetaAdvertisers.length > 0 && canPopulate('meta', 'advertisers') && (
            <div id="section-advertisers" style={{ background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '12px', padding: '1.25rem', marginBottom: '1.5rem' }}>
              <div style={{ marginBottom: '0.75rem' }}>
                <strong style={{ fontSize: '1.1rem', color: 'var(--text)', display: 'block' }}>
                  <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{dedupedMetaAdvertisers.length.toLocaleString()} advertisers</span> uploaded a contact list containing your info to Meta.
                </strong>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
                {featuredShowcaseAdvertisers.filter(b => matchesSearch(b.display)).map((brandEntity, i) => (
                  <span key={i} className="tag" style={{ background: 'rgba(114, 173, 214, 0.15)', color: 'var(--text-muted)', border: '1px solid rgba(114, 173, 214, 0.3)', padding: '0.35rem 0.75rem' }}>
                    {brandEntity.display}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* 15. SEARCH HISTORY VAULT (RAW MATERIAL DOWN BOTTOM) */}
          {hasGoogle && googleSearchQueries.length > 0 && canPopulate('google', 'searchHistory') && (
            <div style={{ background: 'var(--card-bg)', border: '1px solid var(--accent-hover)', borderRadius: '12px', padding: '1.25rem', marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <div>
                  <strong style={{ fontSize: '1rem', color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <MessageSquare size={18} /> Search History Vault ({googleSearchQueries.length.toLocaleString()} Queries)
                  </strong>
                </div>
                <button
                  className="btn btn-outline"
                  onClick={() => setShowAllSearchQueries(!showAllSearchQueries)}
                  style={{ fontSize: '0.8rem', padding: '0.4rem 0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                >
                  {showAllSearchQueries ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  {showAllSearchQueries ? 'Collapse Search History' : 'Explore Search Vault'}
                </button>
              </div>

              {showAllSearchQueries && (
                <div style={{ marginTop: '1rem', maxHeight: '300px', overflowY: 'auto', background: 'var(--surface-1)', padding: '0.85rem', borderRadius: '8px', border: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                    {filterItems(googleSearchQueries).map((q, i) => (
                      <span key={i} className="tag" style={{ background: 'var(--surface-3)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
                        {q}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          </>)}

          {/* 16. PRIVACY PANEL (INSPECTABLE CSP PROOF) */}
          <div id="section-privacy"><PrivacyPanel openProofSignal={proofSignal} /></div>

        </div>
      )}

      {/* V4.0 PRIVACY TIER MODAL */}
      {showTierModal && (
        <PrivacyTierModal
          acts={googleActs}
          inferences={googleInferences}
          youtube={googleYtInsights.watched.map(([ch]) => ch)}
          music={googleYtInsights.listened.map(([artist]) => artist)}
          currentTier={privacyTier}
          apiKey={byokKey}
          onApiKeyChange={setByokKey}
          metaInferences={hasMeta ? heroInferences : []}
          advertisers={hasMeta ? dedupedMetaAdvertisers.map(a => a.display) : []}
          inboxReport={inboxReport}
          excludeLocations={homeExclusions}
          onSelectTier={tier => setPrivacyTier(tier)}
          onModelResult={res => setModelResult(res)}
          onClose={() => setShowTierModal(false)}
        />
      )}
    </div>
  );
};
