import type { TermIntent } from './intent';
import { displayTitle, confidencePhrase } from './intent';

// v5.0 §1–3: the results are a single second-person paragraph, ordered by
// surprise, every meaningful phrase a colored tap-target. Slots are OMITTED
// when there's no specific evidence — a generic clause turns the whole thing
// from uncanny into astrology (the anti-horoscope rule).

export type SpanCategory = 'intent' | 'identity' | 'exposure' | 'privacy';

export interface NarrativeSpan {
  text: string;
  category: SpanCategory;
  target: string; // element id to scroll to / expand
}

// A rendered narrative is an ordered mix of plain strings and tappable spans.
export type NarrativeSegment = string | NarrativeSpan;

export interface NarrativeInput {
  topIntents: TermIntent[];   // headline-worthy, already clustered
  interests?: string[];       // top standing interests, most-signal first
  homeMetro?: string;         // e.g. "Dallas"
  travelsOften?: boolean;
  demographics: string[];     // e.g. ["college-educated", "upper-middle income", "single"]
  piiCount: number;
  advertiserCount?: number;   // Meta contact-list advertisers
  advertiserNames?: string[]; // the most personal-feeling advertiser names, pre-ranked
}

// Rank advertiser names by "how unsettling is it that THIS has my contact info".
// A therapy practice, a photographer, or a niche life-event business reads as
// far more personal than "Amazon" — that specificity is the exposure wow.
export function personalness(name: string): number {
  let s = 0;
  if (/therapy|coaching|counseling|clinic|medical|dental/i.test(name)) s += 3; // health-adjacent
  if (/photography|photographer|studio/i.test(name)) s += 2;                    // personal-service
  if (/church|parent|family|wedding|funeral/i.test(name)) s += 2;              // life-event
  if (/university|college|school/i.test(name)) s += 1;
  const words = name.trim().split(/\s+/).length;
  if (words >= 3 && !/\b(inc|llc|corp|co)\b/i.test(name)) s += 1;              // specific niche name
  return s;
}

// Duty of care (addendum §4d): personalness deliberately favors health-adjacent
// names, so it must NOT surface an advertiser whose name reveals a genuinely
// sensitive inference about the user (a fertility clinic, a rehab, a debt-relief
// or criminal-defense firm) as a headline. This is narrower than the input
// taxonomy on purpose — a benign "Rooted Rhythm Therapy and Parent Coaching"
// stays, "Dallas Addiction Recovery" does not.
const SENSITIVE_ADVERTISER = /\b(addiction|recovery|rehab|detox|sober|methadone|suboxone|alcoholics? anonymous|narcotics anonymous|planned parenthood|abortion|fertility|\bivf\b|reproductive|psychiatr|mental health|suicide|crisis|\bhiv\b|\bstd\b|\bsti\b|oncolog|cancer|dialysis|hospice|conversion therapy|\blgbtq?\b|debt relief|debt consolidation|bankruptcy|payday|foreclosure|bail bond|criminal defense|dui\b|divorce (lawyer|attorney|law)|immigration (lawyer|attorney|law)|deportation|weight ?loss|bariatric|gambling|casino)\b/i;

// The top-N most personal-feeling advertiser names, for the exposure clause.
export function pickPersonalAdvertisers(names: string[], n = 3): string[] {
  const seen = new Set<string>();
  return names
    .map(name => name.trim())
    .filter(name => {
      const k = name.toLowerCase();
      if (!name || seen.has(k)) return false;
      seen.add(k);
      if (SENSITIVE_ADVERTISER.test(name)) return false; // never headline a sensitive advertiser
      return personalness(name) > 0;
    })
    .sort((a, b) => personalness(b) - personalness(a))
    .slice(0, n);
}

// A "plan" is a present-tense thing you're about to DO (the uncanny part);
// a "habit" (gaming, watching) is who you are, and belongs with identity.
const PLAN_KIND = /trip|travel|car shopping|\bjob\b|event|home project/i;
const isPlan = (i: TermIntent) => PLAN_KIND.test(i.kind || '');

// Semantic concepts, for de-duping the identity clause. Travel and gaming are
// handled elsewhere (the trip intents / travelsOften, and the game habit), so
// an interest that merely restates them is dropped — never "frequent traveler
// who travels often".
const CONCEPTS: RegExp[] = [
  /travel|traveler|trip|vacation|flight/i,     // 0: travel — covered by intents + travelsOften
  /gamer|gaming|\bgame\b/i,                     // 1: gaming — covered by the habit
  /foodie|home ?cook|cooking|dining|\bfood\b/i,
  /fitness|workout|\bgym\b|exercise/i,
  /invest|finance|personal finance|money|stock/i,
  /home ?reno|home ?improvement|\bdiy\b|renovation/i,
  /parent|family|\bkids\b/i,
  /developer|technical|\btech\b|engineer/i,
  /premium|luxury|shopper/i,
  /sports?|betting|bettor/i,
];
const conceptOf = (label: string): number => CONCEPTS.findIndex(re => re.test(label));

// Salience = VOLUME × INTENSITY × recency × stage. The earlier version keyed on
// recency alone, so a thin-but-recent intent (Amazon, 26 searches / 7 days,
// "recently looking into") outranked a deep, sustained one (Palworld, 215
// searches / 24 days, "actively planning") and the paragraph named the wrong
// habit — objectively less accurate, which reads as horoscope. Rank by how much
// someone is actually DOING a thing, and tie the stage boost to the SAME
// confidence phrase the card pill shows, so the ranking and the pill can never
// disagree.
function salience(i: TermIntent): number {
  const totalCount = i.recentCount + (i.priorCount ?? 0);
  const volume = Math.log1p(totalCount);                       // 215 >> 26, log-damped
  const intensity = i.recentCount / Math.max(i.recentDays, 1); // searches/day in window
  const recency = i.recentDays <= 7 ? 1.2 : i.recentDays <= 30 ? 1.0 : 0.7;
  const stage = confidencePhrase(i);
  const stageBoost =
    stage === 'actively planning' ? 1.5 :
    stage === 'just started researching' ? 1.3 :
    stage === 'actively researching' ? 1.2 : 1.0;
  return volume * intensity * recency * stageBoost;
}

// Subordinating phrase for the runner-up intent, so it reads as a hint behind
// the lead, not a second equal plan.
function subordinatePhrase(i: TermIntent): string {
  const t = displayTitle(i.term);
  const kind = i.kind || '';
  if (/trip|travel/.test(kind)) return `a ${t} trip warming up behind it`;
  if (/car shopping/.test(kind)) return `a ${t} on your radar`;
  return `${t} in the mix`;
}

// A present-participle verb that reads naturally after "you're [also] …".
// Intensity (many recent searches) beats pure novelty — a 53-search trip is
// "planning", not "starting to look into", even if it's all in the last days.
function confVerb(i: TermIntent): string {
  if (i.lift > 20 && i.recentCount > 15) return 'planning';
  if (i.recentDays <= 3 && (i.lift > 50 || i.novel)) return 'starting to look into';
  if (i.lift > 10) return 'researching';
  return 'looking into';
}

function intentPhrase(i: TermIntent): string {
  const t = displayTitle(i.term);
  const v = confVerb(i);
  const kind = i.kind || '';
  if (/trip|travel/.test(kind)) return `${v === 'planning' ? 'planning' : v} a ${t} trip`;
  if (/car shopping/.test(kind)) return `shopping for a ${t}`;
  if (/gaming/.test(kind)) return `deep into ${t}`;
  if (/home project/.test(kind)) return `in the middle of a home project`;
  if (/job/.test(kind)) return `on a job hunt`;
  if (/event/.test(kind)) return `planning a ${t} event`;
  return `${v} ${t}`;
}

function span(text: string, category: SpanCategory, target: string): NarrativeSpan {
  return { text, category, target };
}

export function buildNarrative(input: NarrativeInput): NarrativeSegment[] {
  const seg: NarrativeSegment[] = [];
  const { topIntents, interests = [], homeMetro, travelsOften, demographics, piiCount, advertiserCount, advertiserNames } = input;

  const plans = topIntents.filter(isPlan).sort((a, b) => salience(b) - salience(a));
  const trips = plans.filter(p => /trip|travel/i.test(p.kind || ''));
  const otherPlans = plans.filter(p => !/trip|travel/i.test(p.kind || ''));
  // The habit facet is the STRONGEST non-plan by salience, not whichever
  // happened to sort first (that's how "deep into Amazon" beat Palworld).
  const habit = topIntents.filter(i => !isPlan(i)).sort((a, b) => salience(b) - salience(a))[0];

  // 1. LEAD with the strongest plan (detailed); SUBORDINATE a second trip; then
  //    add the strongest DISTINCT non-trip plan (a Lucid purchase) — a new facet,
  //    not a third co-equal blur. One sharp lead + a hint + a distinct wow.
  const leadPlan = trips[0] || otherPlans[0];
  const secondTrip = trips[0] ? trips[1] : undefined;
  const distinctPlan = trips[0] ? otherPlans[0] : otherPlans[1];

  let opened = false;
  if (leadPlan) {
    seg.push('Right now, you’re ');
    seg.push(span(intentPhrase(leadPlan), 'intent', 'section-intents'));
    if (secondTrip) {
      seg.push(', with ');
      seg.push(span(subordinatePhrase(secondTrip), 'intent', 'section-intents'));
    }
    if (distinctPlan) {
      seg.push(' — and ');
      seg.push(span(intentPhrase(distinctPlan), 'intent', 'section-intents'));
    }
    seg.push('.');
    opened = true;
  }

  // 2. Who you are — DISTINCT facets only. Drop any interest that restates
  //    travel (covered above) or gaming (covered by the habit), and never
  //    stack two phrases from the same concept.
  const usedConcepts = new Set<number>([0]); // travel is already covered
  if (habit) usedConcepts.add(1);            // gaming is covered by the habit
  const identityInterests: string[] = [];
  for (const label of interests) {
    const c = conceptOf(label);
    if (c === -1 || !usedConcepts.has(c)) {
      identityInterests.push(label);
      if (c !== -1) usedConcepts.add(c);
      if (identityInterests.length >= (habit ? 1 : 2)) break;
    }
  }

  if (identityInterests.length > 0 || habit) {
    seg.push(opened ? ' You’re ' : 'You’re ');
    if (identityInterests.length > 0) {
      const facets = identityInterests.map(l => l.toLowerCase()).join(' and ');
      seg.push(span(`a ${homeMetro ? `${homeMetro}-area ` : ''}${facets}`, 'identity', 'section-traits'));
      // "who travels often" only when NO trip was already named — otherwise it
      // just echoes the Maui/Gulf Shores plans the sentence opened with.
      if (travelsOften && trips.length === 0) seg.push(' who travels often');
      if (habit) { seg.push(', currently '); seg.push(span(`deep into ${displayTitle(habit.term)}`, 'identity', 'section-intents')); }
    } else if (habit) {
      seg.push(span(`deep into ${displayTitle(habit.term)}`, 'identity', 'section-intents'));
    }
    seg.push('.');
  }

  // 3. Demographics (Meta) — "to an advertiser you look…".
  if (demographics.length > 0) {
    seg.push(' To an advertiser, you look ');
    seg.push(span(demographics.join(', '), 'identity', 'section-persona'));
    seg.push('.');
  }

  // 4. The exposure punch — always closes. Pair the PII count with the
  // advertiser count; together they're the "how exposed am I" gut-punch.
  if (piiCount > 0 || (advertiserCount && advertiserCount > 0)) {
    seg.push(' And in the last month, your searches turned up ');
    if (piiCount > 0) seg.push(span(`${piiCount.toLocaleString()} personal identifiers`, 'exposure', 'section-pii'));
    if (advertiserCount && advertiserCount > 0) {
      seg.push(piiCount > 0 ? ' and ' : '');
      seg.push(span(`${advertiserCount.toLocaleString()} companies that uploaded your contact info to Meta`, 'exposure', 'section-advertisers'));
      // Names beat the count: "20,344 companies" is abstract; a therapy practice
      // or a photographer you've never heard of holding your contact info is
      // visceral. Surface the most personal-feeling few. (Display only — these
      // are the user's own local data; they never enter a payload.)
      if (advertiserNames && advertiserNames.length > 0) {
        seg.push(', including ');
        seg.push(span(advertiserNames.slice(0, 3).join(', '), 'exposure', 'section-advertisers'));
      }
    }
    seg.push(' — ');
    // Causal + verifiable, not a bare claim: it explains the mechanism (found
    // here, not sent) and the span taps to the inspectable proof panel.
    seg.push(span('every one found and shown to you right here on your device', 'privacy', 'section-privacy'));
    seg.push('. Nothing was uploaded — refresh this page and it’s all gone.');
  }

  return seg;
}

// True when there's enough specific signal to be worth showing at all.
export function hasNarrative(seg: NarrativeSegment[]): boolean {
  return seg.some(s => typeof s !== 'string' && (s.category === 'intent' || s.category === 'identity'));
}

// v5.0 §3 — turn a model-written paragraph + span list into renderable
// segments. The scroll target is derived from category (not trusted from the
// model), so spans always land on a real section.
const CATEGORY_TARGET: Record<SpanCategory, string> = {
  intent: 'section-intents',
  identity: 'section-traits',
  exposure: 'section-pii',
  privacy: 'section-privacy',
};

export function modelNarrativeToSegments(
  narrative: string,
  spans: { text: string; category: SpanCategory }[]
): NarrativeSegment[] {
  // Locate each span's first position; drop ones not found; sort by position;
  // skip overlaps.
  const located = spans
    .map(s => ({ ...s, at: narrative.indexOf(s.text) }))
    .filter(s => s.at >= 0)
    .sort((a, b) => a.at - b.at);

  const out: NarrativeSegment[] = [];
  let cursor = 0;
  for (const s of located) {
    if (s.at < cursor) continue; // overlap — skip
    if (s.at > cursor) out.push(narrative.slice(cursor, s.at));
    out.push({ text: s.text, category: s.category, target: CATEGORY_TARGET[s.category] });
    cursor = s.at + s.text.length;
  }
  if (cursor < narrative.length) out.push(narrative.slice(cursor));
  return out;
}
