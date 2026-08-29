// v5.0 §3 — derive the SHARPEST home signal from the user's own export, purely
// for Module 1's coarse→precise reveal ("the IP put you in the metro; your own
// Maps history narrows it to a block"). This is INFERRED PII and inferred PII
// is still PII: the output is Tier-1 / local-only, ALWAYS. It never enters a
// payload — deriveHome() hands its precise tokens to buildAnalysisPayload's
// excludeLocations guard so the whole pipeline drops any query that names them.
//
// The reveal is deliberately calm, not paranoid: the point is that YOUR OWN
// data already pins this, shown to you and no one else, so you can see exactly
// what an ad network reconstructs — then refresh and it's gone.

// A street address is unambiguous and highest-precision; a specific suburb is
// the next rung; below that is only the coarse metro, which is not precise
// enough to be PII and is what the summary card always shows.
export type HomePrecision = 'address' | 'suburb';

export interface DerivedHome {
  precise: string;               // sharpest label, e.g. "4821 Maple St" or "Bedford"
  precision: HomePrecision;
  confidence: 'high' | 'medium' | 'low';
  metro: string | null;          // coarse, safe to display; the summary-card label
  exclusions: string[];          // precise tokens to keep OUT of any payload (never the metro)
}

export interface DeriveHomeInput {
  addresses?: string[];          // googlePii.address — concrete addresses in the export
  homePlaces?: [string, number][]; // googleTopPlaces.home — ranked places inside the home metro
  travelPlaces?: string[];       // googleTopPlaces.travel — destinations AWAY from home
  metroLabel?: string | null;    // the coarse label already shown (IP city / metro)
}

// Municipality-ish tokens from a place label, for corroboration. "Bedford, TX"
// → ["bedford"]; multi-word places contribute each significant word.
function placeTokens(name: string): string[] {
  return name
    .split(',')[0]
    .toLowerCase()
    .split(/\s+/)
    .filter(w => w.length >= 3);
}

// A concrete street address: a house number followed by a street name and a
// street-type word. Mirrors the scrub's address PII pattern.
const STREET_ADDRESS = /\b(\d{1,6})\s+(([a-z0-9.'-]+\s){1,4}?(st|street|ave|avenue|rd|road|dr|drive|ln|lane|way|blvd|boulevard|ct|court|pl|place|ter|terrace|cir|circle|pkwy|parkway))\b/i;

// Junk that is a region/label, not a specific municipality.
const NOT_A_SUBURB = /^(united states|texas|california|new york|florida|the colony|area|for you|your timeline)$/i;

// The bare municipality name — the token the payload guard word-matches on.
// "Bedford, TX" → "bedford"; "Bedford" → "bedford".
function suburbToken(name: string): string {
  return name.split(',')[0].trim().toLowerCase();
}

function samePlace(a: string | null | undefined, b: string): boolean {
  if (!a) return false;
  return suburbToken(a) === suburbToken(b);
}

export function deriveHome(input: DeriveHomeInput): DerivedHome | null {
  const { addresses = [], homePlaces = [], travelPlaces = [], metroLabel = null } = input;

  // Corroboration sets. An extracted address is only HOME if the home cluster
  // vouches for it and no travel destination claims it — otherwise a resort
  // address researched for a trip ("3050 Wailea Alanui Dr", the Andaz Maui) gets
  // mislabeled as where the user lives. This is the "wrong source into a
  // section" bug class: googlePii.address holds every address in the export,
  // destinations included, so an address needs home context before it fires.
  const homeTokens = new Set(homePlaces.flatMap(([n]) => placeTokens(n)));
  const travelTokens = new Set(travelPlaces.flatMap(placeTokens));

  // 1. ADDRESS — the sharpest signal, but ONLY when corroborated as home: it
  //    must name a home-cluster locality and must NOT name a travel
  //    destination. Exclude both the full string and its "<number> <street>"
  //    core so no payload query can carry it, whatever surrounds it.
  for (const raw of addresses) {
    const m = raw.match(STREET_ADDRESS);
    if (!m) continue;
    const words = raw.toLowerCase().split(/\s+/);
    const namesTravel = words.some(w => travelTokens.has(w));
    const namesHome = words.some(w => homeTokens.has(w));
    if (namesTravel || !namesHome) continue; // not corroborated as home — skip
    const core = `${m[1]} ${m[2]}`.replace(/\s+/g, ' ').trim();
    const exclusions = Array.from(new Set([raw.trim().toLowerCase(), core.toLowerCase()]));
    return {
      precise: core,
      precision: 'address',
      confidence: 'high',
      metro: metroLabel,
      exclusions,
    };
  }

  // 2. SUBURB — the specific municipality the Maps history centers on. Pick the
  //    highest-activity home place that is a real municipality and sharper than
  //    the coarse metro label. Frequency is the signal: you pan the map where
  //    you live. Confidence scales with how dominant that place is.
  const candidates = homePlaces
    .filter(([name]) => name && !NOT_A_SUBURB.test(name.trim()))
    .filter(([name]) => !samePlace(metroLabel, name)); // must add precision over the metro

  if (candidates.length > 0) {
    const [topName, topCount] = candidates[0];
    const secondCount = candidates[1]?.[1] ?? 0;
    // Dominant + repeated → medium; thin or contested → low. Never "high":
    // only a literal address earns that.
    const dominant = secondCount === 0 || topCount >= secondCount * 1.3;
    const confidence: DerivedHome['confidence'] =
      topCount >= 5 && dominant ? 'medium' : 'low';
    return {
      precise: topName.split(',')[0].trim(),
      precision: 'suburb',
      confidence,
      metro: metroLabel,
      exclusions: [suburbToken(topName)],
    };
  }

  return null;
}
