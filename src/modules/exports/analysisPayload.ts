import type { Act } from './myActivity';
import type { Inference } from './inference';
import type { InboxAnalysisReport } from '../inbox/types';
import { buildRawPrompt } from './phonePromptRaw';
import { hasPII, isSensitiveEntity, flagNamedPerson } from './scrub';

export interface MetaProfileSection {
  demographics: string[];
  topAdvertisers: string[];
  advertiserCount: number;
}

export interface InboxSignalsSection {
  topSenders: string[];
  trackingPixels: number;
  clickTrackers: number;
  messagesScanned: number;
}

export interface AnalysisPayload {
  recentQueries: string[];
  queryWeeks: { week: string; queries: string[] }[];
  youtubeChannels: string[];
  musicArtists: string[];
  standingInterests: string[];
  // Present only when the user explicitly opts into cross-source enrichment.
  metaProfile?: MetaProfileSection;
  inboxSignals?: InboxSignalsSection;
}

export interface CrossSourceInputs {
  includeCrossSource?: boolean;
  metaInferences?: { label: string }[];
  advertisers?: string[];
  inbox?: InboxAnalysisReport | null;
}

// Cross-source data leaves the device too, so it passes the safety boundary:
// drop PII, sensitive-category text/entities, AND anything that looks like a
// personal name. The advertiser list mixes real brands with Instagram handles
// and actual people's names (the real Instagram export leaked the user's own
// name as an advertiser). Identity may never leave (non-negotiable
// #3), so a two-word name is dropped even at the cost of a few multi-word
// brands ("Delta Air Lines") — losing a brand from the sample is harmless;
// leaking a name is the exact harm this tool exists to prevent. Decoded
// recipient emails are NEVER included — the user's own address is PII.
function keepCrossToken(s: string): boolean {
  const t = s.trim();
  if (!t) return false;
  if (hasPII(t)) return false;
  if (isSensitiveEntity(t)) return false;
  if (flagNamedPerson(t).isPerson) return false;
  return true;
}

function dedupeKeep(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of list) {
    if (!keepCrossToken(s)) continue;
    const k = s.trim().toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s.trim());
  }
  return out;
}

// v5.0 §3 — the derived-home guardrail. Precise location (a street address or
// the specific home suburb) is INFERRED PII, and inferred PII is still PII: it
// is derived locally for Module 1's coarse→precise reveal and must be Tier-1 /
// local-only, ALWAYS. Addresses are already dropped by hasPII, but a bare
// suburb ("Bedford") is not address-shaped and would otherwise sail into a
// payload. So we drop — whole-query, never partial — any query that names an
// excluded precise-location token. The coarse metro ("Dallas") is deliberately
// NOT excluded: it is behavior-grade, it is all the summary card ever shows,
// and excluding it would gut every travel query. Losing a handful of queries
// that happen to mention the home suburb is the same acceptable trade the
// two-word-name drop already makes — leaking where someone lives is the exact
// harm this tool exists to prevent.
function makeLocationGuard(excludeLocations: string[]): (text: string) => boolean {
  const tokens = excludeLocations
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);
  if (!tokens.length) return () => false;
  const escaped = tokens.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  // Word-boundary match so "bedford" hits "directions from Bedford" but the
  // metro token, which we never put in this list, can't accidentally match.
  const re = new RegExp(`(^|\\W)(${escaped.join('|')})(\\W|$)`, 'i');
  return (text: string) => re.test(text);
}

export function buildAnalysisPayload(
  acts: Act[],
  inferences: Inference[],
  youtubeChannels: string[] = [],
  musicArtists: string[] = [],
  includeSensitive = false,
  cross?: CrossSourceInputs,
  // v5.0 §3: precise-location tokens (address, home suburb) derived locally by
  // deriveHome(). NEVER the metro. Whole queries naming any of these are
  // dropped before anything can leave the device.
  excludeLocations: string[] = []
): AnalysisPayload {
  const namesExcludedLocation = makeLocationGuard(excludeLocations);

  // Queries come from the structured buckets, never re-parsed out of the
  // rendered prompt text — parsing prose split on commas and fragmented any
  // query containing one (the v4.2 no-fragments violation).
  const rawResult = buildRawPrompt(acts, { includeSensitive, max: 60 });
  const activeInferences = inferences
    .filter(i => includeSensitive || !i.sensitive)
    .map(i => i.label)
    .filter(l => !namesExcludedLocation(l));

  const payload: AnalysisPayload = {
    recentQueries: rawResult.included.filter(q => !namesExcludedLocation(q)),
    queryWeeks: rawResult.buckets.map(b => ({
      week: b.label,
      queries: b.queries.filter(q => !namesExcludedLocation(q)),
    })),
    youtubeChannels: youtubeChannels.slice(0, 10),
    musicArtists: musicArtists.slice(0, 10),
    standingInterests: activeInferences.slice(0, 8),
  };

  if (cross?.includeCrossSource) {
    payload.metaProfile = {
      demographics: dedupeKeep((cross.metaInferences ?? []).map(i => i.label))
        .filter(l => !namesExcludedLocation(l)).slice(0, 12),
      topAdvertisers: dedupeKeep(cross.advertisers ?? [])
        .filter(a => !namesExcludedLocation(a)).slice(0, 40),
      advertiserCount: (cross.advertisers ?? []).length,
    };

    if (cross.inbox) {
      payload.inboxSignals = {
        topSenders: dedupeKeep(cross.inbox.dkimVendorsRanked.map(([domain]) => domain))
          .filter(d => !namesExcludedLocation(d)).slice(0, 15),
        trackingPixels: cross.inbox.totalTrackingPixels,
        clickTrackers: cross.inbox.totalClickTrackingLinks,
        messagesScanned: cross.inbox.totalMessagesProcessed,
        // NOTE: decodedEmailLinks intentionally omitted — that is the user's
        // own email address (PII), never sent.
      };
    }
  }

  return payload;
}
