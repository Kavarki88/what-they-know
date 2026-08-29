import type { Act } from './myActivity';

const DAY = 86_400_000;

const STOP = new Set([
  'the','a','to','for','in','of','near','how','what','best','my','is','on','and','2025','2026','2027','review','www','com','site','http','https','vs','me','you','find','buy','top','good',
  'searched','watched','visited','topic','topics','viewed','used','read','listened','directions','installed','looked','booked','notification','notifications','including','explored','dismissed',
  'new','from','get'
]);

export const INTENT_SOURCES = new Set(['Search', 'Maps', 'Shopping', 'Flights', 'Hotels']);
export const SEEKING_VERB = /^(Searched for|Directions to|Booked|Looked up)$/i;

export const AIRPORTS: Record<string, string> = {
  ogg: 'maui', hnl: 'honolulu', koa: 'kona', lih: 'kauai', ita: 'kona',
  dfw: '', dal: '',
  lax: 'los angeles', sfo: 'san francisco', jfk: 'new york', lga: 'new york', ewr: 'new york',
  ord: 'chicago', den: 'denver', sea: 'seattle', las: 'las vegas', mia: 'miami',
  msy: 'new orleans', cun: 'cancun', yul: 'montreal', lhr: 'london',
};

export function expandAirports(text: string): string {
  if (!text) return '';
  const flightCtx = /\bflights?\b|\bfly\b|\bairport\b|\bnonstop\b|\blayover\b|\bdeparting\b|\bround ?trip\b/i.test(text);
  if (!flightCtx) return text;
  return text.replace(/\b[a-z]{3}\b/gi, m => {
    const code = m.toLowerCase();
    return code in AIRPORTS ? AIRPORTS[code] : m;
  }).replace(/\s+/g, ' ').trim();
}

export function terms(text: string): string[] {
  if (!text) return [];
  const expanded = expandAirports(text);
  const cleaned = expanded.toLowerCase()
    .replace(/\b(?:site|intitle|inurl|intext|filetype):\S+/g, '')
    .replace(/\b(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+\.(?:com|org|net|io|gov|edu|co)\b\S*/g, '')
    .replace(/["']/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ');
  const w = cleaned.split(/\s+/).filter(t => t.length > 2 && !STOP.has(t));
  const grams: string[] = [];
  for (let i = 0; i < w.length; i++) {
    grams.push(w[i]);
    if (i + 1 < w.length) grams.push(`${w[i]} ${w[i + 1]}`);
    if (i + 2 < w.length) grams.push(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
  }
  return grams;
}

function rateLift(recentCount: number, totalCount: number, windowDays: number, spanDays: number) {
  const recentRate = recentCount / windowDays;
  const priorCount = totalCount - recentCount;
  const priorDays  = Math.max(spanDays - windowDays, 1);
  const priorRate  = priorCount / priorDays;
  return priorRate > 0 ? recentRate / priorRate : (recentCount >= 4 ? 20 : 0);
}

// Labels complete the sentence "Looks like you're ___." — keep them verb phrases.
const INTENT_KIND: [RegExp, string][] = [
  [/lucid|tesla|rivian|bronco|4runner|mustang|truck|suv|sedan|ev\b|lease|mpg/i, 'car shopping'],
  [/weekley|builder|remodel|renovation|contractor|flooring|countertop|hvac/i,   'working on a home project'],
  [/maui|cancun|hyatt|resort|flights?|airbnb|itinerary|passport/i,              'planning a trip'],
  [/job|resume|interview|salary|linkedin|offer letter/i,                        'job hunting'],
  [/wedding|venue|registry|caterer/i,                                           'planning an event'],
  [/palworld|pokemon|game|steam|nintendo|ps5|xbox/i,                            'deep in gaming research'],
  [/fodzyme|gut health|digestive|allergy|symptom/i,                             'researching health & wellness'],
];

export function intentKind(term: string): string | null {
  for (const [re, kind] of INTENT_KIND) if (re.test(term)) return kind;
  return null;
}

export function displayTitle(t: string): string {
  return t.replace(/\b\w/g, c => c.toUpperCase());
}

// Plain-language confidence (v5.0 §6): a normal person doesn't need "229x lift"
// — they need to feel seen. Map the recency/intensity to a human phrase.
export function confidencePhrase(i: {
  recentDays: number; lift: number; recentCount: number; novel: boolean;
}): string {
  if (i.recentDays <= 3 && (i.lift > 50 || i.novel)) return 'just started researching';
  if (i.lift > 20 && i.recentCount > 15) return 'actively planning';
  if (i.lift > 10) return 'actively researching';
  return 'recently looking into';
}

export interface TermIntent {
  term: string;
  kind: string | null;
  recentCount: number;
  recentDays: number;
  priorCount: number;
  novel: boolean;
  lift: number;
  score: number;
  queryIds: Set<number>;
  memberTerms?: string[];
  evidence: { source: string; text: string; time?: string }[];
  isTrip?: boolean;
}

export const KNOWN_ENTITY = /\b(palworld|maui|hawaii|honolulu|lucid|gulf shores|tesla|rivian|andaz|hyatt|amazon)\b/i;
export const GENERIC_PHRASE = /\b(dedicated server|beach base|best|location|where|how|marketplace|partner|near|cheap|guide|tutorial|near me|review)\b/i;
const GENERIC = /^(where|how|get|best|site|www|com|stock|base|pals?|near|find|buy|review|price|vs|top|good|the|with|maps|youtube|google|new)$/i;

export function isGeneric(t: string): boolean {
  return GENERIC.test(t) || GENERIC_PHRASE.test(t);
}

export function leadScore(t: TermIntent): number {
  const breadth   = t.queryIds ? t.queryIds.size : t.recentCount;
  const known     = KNOWN_ENTITY.test(t.term) ? 4 : 1;
  const proper    = /^[a-z]+$/.test(t.term) && t.term.length > 6 ? 1.5 : 1;
  const words     = t.term.split(' ').length;
  const multi     = (words > 1 && !isGeneric(t.term)) ? 1.5 : 1;
  const generic   = isGeneric(t.term) ? 0.1 : 1;
  return breadth * known * proper * multi * generic;
}

export function pickLead(members: TermIntent[]): TermIntent {
  return [...members].sort((a, b) => leadScore(b) - leadScore(a))[0];
}

export function isHeadlineWorthy(lead: TermIntent, isTrip = false): boolean {
  if (isTrip || lead.isTrip) return true;
  if (KNOWN_ENTITY.test(lead.term)) return true;
  if (isGeneric(lead.term)) return false;
  if (lead.term.replace(/\s/g, '').length <= 3) return false;
  const proper = /^[a-z]+$/.test(lead.term) && lead.term.length > 6;
  return proper || lead.recentCount >= 20;
}

export function detectTermIntents(acts: Act[], windowDays = 30): TermIntent[] {
  const withTime = acts.filter(a => a.ts).sort((a, b) => b.ts! - a.ts!);
  if (!withTime.length) return [];

  const now = withTime[0].ts!;
  const oldest = withTime[withTime.length - 1].ts!;
  const spanDays = Math.max((now - oldest) / DAY, windowDays + 1);
  const cutoff = now - windowDays * DAY;

  const recentCount = new Map<string, number>();
  const totalCount  = new Map<string, number>();
  const recentDays  = new Map<string, Set<number>>();
  const queryIds    = new Map<string, Set<number>>();

  for (let id = 0; id < withTime.length; id++) {
    const a = withTime[id];
    if (!INTENT_SOURCES.has(a.source)) continue;
    if (a.verb && !SEEKING_VERB.test(a.verb)) continue;

    const isRecent = a.ts! >= cutoff;
    const day = Math.floor(a.ts! / DAY);

    for (const t of new Set(terms(a.text))) {
      totalCount.set(t, (totalCount.get(t) ?? 0) + 1);
      if (isRecent) {
        recentCount.set(t, (recentCount.get(t) ?? 0) + 1);
        if (!recentDays.has(t)) recentDays.set(t, new Set());
        recentDays.get(t)!.add(day);
        if (!queryIds.has(t)) queryIds.set(t, new Set());
        queryIds.get(t)!.add(id);
      }
    }
  }

  const out: TermIntent[] = [];
  for (const [term, rc] of recentCount) {
    if (rc < 4) continue;
    const tc = totalCount.get(term)!;
    const prior = tc - rc;
    const novel = prior === 0;
    const lift = rateLift(rc, tc, windowDays, spanDays);
    const days = recentDays.get(term)!.size;
    const score = rc * days * (novel ? 5 : Math.min(lift, 10));
    const qIds = queryIds.get(term) ?? new Set();

    out.push({
      term,
      kind: intentKind(term),
      recentCount: rc,
      recentDays: days,
      priorCount: prior,
      novel,
      lift,
      score,
      queryIds: qIds,
      evidence: withTime
        .filter(a => INTENT_SOURCES.has(a.source) && (!a.verb || SEEKING_VERB.test(a.verb)) && terms(a.text).includes(term))
        .slice(0, 5)
        .map(a => ({ source: a.source, text: a.text, time: a.time })),
    });
  }

  return out;
}

// Directional: how much of the CANDIDATE lives inside the host. Symmetric
// min-set containment let a broad generic term ("beach", mostly Palworld
// queries) hitch onto a tiny Maui cluster because the few Maui-beach queries
// were fully contained in it — dragging hundreds of foreign query ids along
// and producing the "Maui = Palworld" merge downstream.
function containedIn(candidate: Set<number>, host: Set<number>): number {
  if (!candidate.size) return 0;
  let inter = 0;
  for (const x of candidate) if (host.has(x)) inter++;
  return inter / candidate.size;
}

export function clusterIntents(intents: TermIntent[]): TermIntent[] {
  const sorted = [...intents].sort((a, b) => b.queryIds.size - a.queryIds.size);
  const clusters: TermIntent[][] = [];

  for (const t of sorted) {
    const home = clusters.find(c =>
      c.some(m => containedIn(t.queryIds, m.queryIds) >= 0.5)
    );
    if (home) home.push(t);
    else clusters.push([t]);
  }

  return clusters.map(members => {
    const lead = pickLead(members);
    const allIds = new Set<number>();
    for (const m of members) for (const id of m.queryIds) allIds.add(id);

    // Title-in-evidence guard (v3.8): membership is checked in the same
    // terms() vocabulary the title came from (stopword-stripped, airport-
    // expanded), not by raw substring — "bunch friends" IS in the evidence
    // "brady bunch and friends", and "maui" IS in "flights dfw to ogg".
    const termLower = lead.term.toLowerCase();
    if (lead.evidence.length > 0) {
      const matches = lead.evidence.filter(e => terms(e.text).includes(termLower));
      const ratio = matches.length / lead.evidence.length;
      if (ratio < 0.2) {
        console.warn(`[Cluster Guard] Card title "${lead.term}" appears in only ${(ratio * 100).toFixed(0)}% of evidence queries.`);
      }
    }

    return {
      ...lead,
      memberTerms: members.map(m => m.term).filter(x => x !== lead.term),
      recentCount: allIds.size,
      queryIds: allIds,
    };
  })
  .filter(c => !isGeneric(c.term) || (c.memberTerms?.length ?? 0) > 0)
  .sort((a, b) => leadScore(b) - leadScore(a))
  .slice(0, 10);
}
