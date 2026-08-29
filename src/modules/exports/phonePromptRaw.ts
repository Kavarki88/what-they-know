import type { Act } from './myActivity';
import { hasPII, isCoherent, SENSITIVE_Q, flagNamedPerson, flagOrgs } from './scrub';

const DAY = 86_400_000;
const WINDOW_DAYS = 30;

export interface RawPromptOptions {
  includeSensitive?: boolean;
  max?: number;
  removeFlagged?: boolean;
  /**
   * Per-query consent from the review screen (v4.1 §4): amber-flagged
   * queries the user explicitly chose to include, keyed by lowercased text.
   * Only queries that are actually amber-flagged can be re-included this way
   * — red/withheld queries are never eligible.
   */
  allowedFlagged?: Set<string>;
}

export interface QueryBucket {
  label: string;
  queries: string[];
}

export interface RawPromptResult {
  prompt: string;
  included: string[];
  buckets: QueryBucket[];
  flaggedAmber: string[];
  heldRed: string[];
}

export type Decision =
  | { keep: true; text: string }
  | { keep: false; reason: 'pii' | 'sensitive' | 'person' | 'org' | 'incoherent' };

export function screen(raw: string, opts: { includeSensitive: boolean }): Decision {
  const q = raw.trim();
  if (!q) return { keep: false, reason: 'incoherent' };

  // 1. PII drop (whole-query, v4.2 §1)
  if (hasPII(q)) return { keep: false, reason: 'pii' };

  // 2. Named-individual filter (v4.1 §2). Person + sensitive context is
  // withheld unconditionally — includeSensitive does NOT resurrect it.
  const personCheck = flagNamedPerson(q);
  if (personCheck.isPerson) {
    if (personCheck.isSensitive) return { keep: false, reason: 'sensitive' };
    return { keep: false, reason: 'person' };
  }

  // 3. Sensitive gate (health incl. non-human, political, financial distress)
  if (!opts.includeSensitive && SENSITIVE_Q.test(q)) return { keep: false, reason: 'sensitive' };

  // 4. Org / employer filter (v4.1 §1)
  if (flagOrgs(q)) return { keep: false, reason: 'org' };

  // 5. Coherence backstop (v4.2 §2)
  if (!isCoherent(q)) return { keep: false, reason: 'incoherent' };

  return { keep: true, text: q };
}

function fuzzyDedup(queries: { text: string; ts: number }[]): { text: string; ts: number }[] {
  const kept: { text: string; ts: number; tokens: Set<string> }[] = [];
  for (const q of queries) {
    const tokens = new Set(q.text.toLowerCase().split(/\s+/).filter(w => w.length > 2));
    if (!tokens.size) continue;

    const dup = kept.find(k => {
      let shared = 0;
      for (const t of tokens) if (k.tokens.has(t)) shared++;
      const minSize = Math.min(tokens.size, k.tokens.size);
      return minSize > 0 && (shared / minSize) >= 0.7;
    });

    if (!dup) kept.push({ ...q, tokens });
  }
  return kept.map(({ text, ts }) => ({ text, ts }));
}

export function buildRawPrompt(acts: Act[], opts: RawPromptOptions = {}): RawPromptResult {
  const includeSensitive = opts.includeSensitive ?? false;
  // No review UI exists yet, so flagged (amber) queries default to REMOVED.
  // The Phase 2.1 review screen is the only place this default may be relaxed.
  const removeFlagged = opts.removeFlagged ?? true;
  const max = opts.max ?? 60;

  const withTime = acts.filter(a => a.ts).sort((a, b) => b.ts! - a.ts!);
  if (!withTime.length) return { prompt: '', included: [], buckets: [], flaggedAmber: [], heldRed: [] };

  const now = withTime[0].ts!;
  const cutoff = now - WINDOW_DAYS * DAY;
  const searches = acts
    .filter(a => a.source === 'Search' && (!a.verb || /Searched for/i.test(a.verb)) && a.ts && a.ts > cutoff)
    .sort((a, b) => b.ts! - a.ts!);

  const seen = new Set<string>();
  const rawKept: { text: string; ts: number }[] = [];
  const flaggedAmber: string[] = [];
  const heldRed: string[] = [];

  for (const a of searches) {
    const text = a.text ? a.text.trim() : '';
    if (!text) continue;

    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const d = screen(text, { includeSensitive });
    if (!d.keep) {
      if (d.reason === 'sensitive') heldRed.push(text);
      else if (d.reason === 'person' || d.reason === 'org') {
        flaggedAmber.push(text);
        const userApproved = opts.allowedFlagged?.has(key) ?? false;
        if ((userApproved || !removeFlagged) && isCoherent(text)) {
          rawKept.push({ text, ts: a.ts! });
        }
      }
      continue;
    }

    rawKept.push({ text: d.text, ts: a.ts! });
    if (rawKept.length >= max * 3) break;
  }

  // Google records partially-typed queries as real "Searched for" entries
  // ("sea leve", "palworld beach bas" — confirmed in real Takeout data, logged
  // seconds before the completed search). Drop any kept query that another
  // query in the window extends mid-word: it is keyboard debris, not intent.
  const windowTexts = [...seen];
  const isKeystrokeFragment = (q: string) => {
    const lq = q.toLowerCase();
    return (
      /[a-z0-9]$/i.test(lq) &&
      windowTexts.some(t => t.length > lq.length && t.startsWith(lq) && /[a-z0-9]/i.test(t[lq.length]))
    );
  };

  const kept = fuzzyDedup(rawKept.filter(k => !isKeystrokeFragment(k.text))).slice(0, max);

  // Adaptive bucketing: tighter windows when activity concentrates in the last week.
  const recent7 = kept.filter(k => k.ts >= now - 7 * DAY).length;
  const useTightBuckets = kept.length > 5 && (recent7 / kept.length) >= 0.8;

  // Inclusive upper bound so the newest query lands in the first bucket;
  // lower bound exclusive so boundaries never double-count.
  const inRange = (ts: number, loDays: number, hiDays: number) =>
    ts <= now - loDays * DAY && ts > now - hiDays * DAY;

  const mkBucket = (label: string, loDays: number, hiDays: number): QueryBucket => ({
    label,
    queries: kept.filter(k => inRange(k.ts, loDays, hiDays)).map(k => k.text),
  });

  const buckets = (useTightBuckets
    ? [
        mkBucket('THIS WEEK (most recent, activity accelerating)', 0, 3),
        mkBucket('EARLIER THIS WEEK', 3, 7),
        mkBucket('EARLIER THIS MONTH', 7, WINDOW_DAYS),
      ]
    : [
        mkBucket('THIS WEEK (most recent)', 0, 7),
        mkBucket('LAST WEEK', 7, 14),
        mkBucket('EARLIER THIS MONTH', 14, WINDOW_DAYS),
      ]
  ).filter(b => b.queries.length > 0);

  const body = buckets.map(b => `${b.label}:\n${b.queries.join(', ')}`).join('\n\n');

  const prompt = [
    `Here are my actual Google searches from the last 30 days, scrubbed of names, addresses, emails, and account numbers, grouped by week (newest first). I haven't told you what I'm doing — figure it out.`,
    ``,
    body,
    ``,
    `Cluster these yourself, then tell me:`,
    `1. What trips or purchases am I planning, and how far along am I?`,
    `2. What can you infer that no single search reveals — the combinations?`,
    `3. What ads will I start seeing next, and which searches trigger each?`,
    `4. Why might I wrongly think my phone was listening — and what's the real explanation?`,
  ].join('\n');

  return { prompt, included: kept.map(k => k.text), buckets, flaggedAmber, heldRed };
}
