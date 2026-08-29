import { expandAirports, pickLead, leadScore, terms, isGeneric, TermIntent } from './intent';

const TRAVEL = /maui|honolulu|kona|kauai|hawaii|cancun|gulf shores|hyatt|andaz|resort|wailea|flights?|airport|hotel|vacation|trip|beach|orleans|seattle|vegas|montreal|london|miami|denver/i;
// Bare generic travel words that must NOT alone make a cluster a trip: a "beach
// base" in a game, a "resort" skin, a "flight" of stairs. Only a SPECIFIC
// destination earns travel-ness. Without this, Palworld's "beach" member term
// dragged the whole gaming cluster into the Maui trip (rc 34 → 215, Palworld
// erased). A bare token equal to one of these can't confer travel-ness; the
// same word inside a multi-word phrase with a real place ("flights maui") still
// does, because that phrase also matches a specific token.
const TRAVEL_GENERIC = /^(beach|resort|hotel|hotels|flight|flights|airport|vacation|trip|trips|travel|island)$/i;
// Packing/shopping-for-a-trip signals — evidence for a trip, never its own plan.
const PACKING = /swimsuit|bathing suit|sunscreen|luggage|suitcase|travel adapter|packing|beach towel|snorkel|skims|reef.?safe/i;
const CITY   = /maui|honolulu|kona|kauai|new orleans|seattle|las vegas|montreal|london|cancun|gulf shores|miami|denver|san diego|san francisco/i;

const REGION_CITIES: Record<string, RegExp> = {
  hawaii: /maui|honolulu|kona|kauai|oahu|wailea|lahaina/i,
};

function isTravel(e: TermIntent): boolean {
  // A term confers travel-ness only if it names something SPECIFIC — matches
  // TRAVEL, isn't a generic phrase, and isn't a bare generic travel word.
  return [e.term, ...(e.memberTerms ?? [])].some(
    t => TRAVEL.test(t) && !isGeneric(t) && !TRAVEL_GENERIC.test(t.trim())
  );
}

// A single shared query id is not co-occurrence — one ambiguous query (or a
// generic term dragging foreign ids) glued unrelated clusters into one trip.
// Require both an absolute and a proportional overlap.
function sharesQuery(a: TermIntent, b: TermIntent): boolean {
  let shared = 0;
  for (const id of a.queryIds) if (b.queryIds.has(id)) shared++;
  const minSize = Math.min(a.queryIds.size, b.queryIds.size);
  return shared >= 2 && minSize > 0 && shared / minSize >= 0.2;
}

function connectedComponents(entities: TermIntent[]): TermIntent[][] {
  const parent = entities.map((_, i) => i);
  const find = (i: number): number => parent[i] === i ? i : (parent[i] = find(parent[i]));
  const union = (a: number, b: number) => { parent[find(a)] = find(b); };

  for (let i = 0; i < entities.length; i++) {
    for (let j = i + 1; j < entities.length; j++) {
      if (sharesQuery(entities[i], entities[j])) union(i, j);
    }
  }

  const groups = new Map<number, TermIntent[]>();
  entities.forEach((e, i) => {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(e);
  });
  return Array.from(groups.values());
}

function placesText(c: TermIntent[]): string {
  return c.flatMap(e => [e.term, ...(e.memberTerms ?? [])]).join(' ');
}

function mergeRegions(components: TermIntent[][]): TermIntent[][] {
  const out = [...components];
  for (const [region, cityRe] of Object.entries(REGION_CITIES)) {
    const regionIdx = out.findIndex(c => new RegExp(`\\b${region}\\b`, 'i').test(placesText(c)) && !cityRe.test(placesText(c)));
    const cityIdx   = out.findIndex(c => cityRe.test(placesText(c)));
    if (regionIdx >= 0 && cityIdx >= 0 && regionIdx !== cityIdx) {
      out[cityIdx] = [...out[cityIdx], ...out[regionIdx]];
      out.splice(regionIdx, 1);
    }
  }
  return out;
}

// A trip must be nameable by an actual destination. No CITY match means this
// component is not a trip — inventing a name from the longest member term is
// how a Palworld cluster got presented as "planning a trip".
function nameTrip(members: TermIntent[]): string | null {
  const termsList = members.flatMap(e => [e.term, ...(e.memberTerms ?? [])]).map(expandAirports);
  for (const t of termsList) {
    const m = t.match(CITY);
    if (m) return m[0].toLowerCase();
  }
  return null;
}

export function clusterTrips(entities: TermIntent[]): TermIntent[] {
  const travel = entities.filter(isTravel);
  const other  = entities.filter(e => !travel.includes(e));

  const components = mergeRegions(connectedComponents(travel));

  const trips: TermIntent[] = [];
  const rejected: TermIntent[] = [];

  for (const members of components) {
    const destName = nameTrip(members);
    if (!destName) {
      rejected.push(...members);
      continue;
    }

    // Card-title guard as a HARD gate (v3.8, roadmap 0.4): the destination
    // name must appear (terms() vocabulary) in the component's own evidence.
    // Generic travel words ("beach", "resort") otherwise glue non-travel
    // clusters into trips — the "Maui = Palworld" mislabel on real data.
    const seenEvidence = new Set<string>();
    const allEvidence = members.flatMap(m => m.evidence).filter(e => {
      const key = e.text.toLowerCase();
      if (seenEvidence.has(key)) return false;
      seenEvidence.add(key);
      return true;
    });
    const matching = allEvidence.filter(e => terms(e.text).includes(destName));
    const ratio = allEvidence.length ? matching.length / allEvidence.length : 0;
    if (ratio < 0.2) {
      rejected.push(...members);
      continue;
    }

    const ids = new Set<number>();
    for (const m of members) for (const id of m.queryIds) ids.add(id);

    const lead = pickLead(members);
    const memberTermsSet = new Set<string>();
    for (const m of members) {
      memberTermsSet.add(m.term);
      if (m.memberTerms) for (const mt of m.memberTerms) memberTermsSet.add(mt);
    }

    trips.push({
      ...lead,
      term: destName,
      kind: 'planning a trip',
      memberTerms: Array.from(memberTermsSet).filter(x => x.toLowerCase() !== destName),
      recentCount: ids.size,
      queryIds: ids,
      // Trip evidence is ONLY queries that name the destination — padding
      // with non-matching evidence would mask a bad merge from the
      // title-in-evidence guard.
      evidence: matching.slice(0, 5),
      isTrip: true,
    });
  }

  // Packing signals (swimsuit, sunscreen, luggage…) are EVIDENCE for a trip,
  // not their own plan. On the demo they surfaced as a standalone "Swimsuit"
  // headline card — clustering shrapnel. Fold them into the largest active
  // trip as evidence; if there's no trip, drop them from the headlines
  // entirely (they're too thin to be a plan on their own).
  const isPacking = (e: TermIntent) =>
    PACKING.test(e.term) || (e.memberTerms ?? []).some(t => PACKING.test(t));
  const packing = other.filter(isPacking);
  const restOther = other.filter(e => !isPacking(e));

  if (trips.length > 0 && packing.length > 0) {
    const target = trips.reduce((a, b) => (b.recentCount > a.recentCount ? b : a));
    for (const p of packing) {
      for (const id of p.queryIds) target.queryIds.add(id);
      target.memberTerms = [...(target.memberTerms ?? []), p.term].filter(x => x.toLowerCase() !== target.term);
      target.evidence = [...target.evidence, ...p.evidence].slice(0, 5);
    }
    target.recentCount = target.queryIds.size;
  }

  return [...trips, ...rejected, ...restOther]
    .sort((a, b) => leadScore(b) - leadScore(a))
    .slice(0, 10);
}
