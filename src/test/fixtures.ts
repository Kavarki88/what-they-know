import type { Act } from '../modules/exports/myActivity';

// Fixed clock so fixtures are deterministic. detectTermIntents/buildRawPrompt
// derive "now" from the newest act, so no real-time dependency exists.
export const NOW = Date.parse('2026-08-20T12:00:00Z');
const DAY = 86_400_000;

export function search(text: string, daysAgo: number): Act {
  const ts = NOW - daysAgo * DAY;
  return {
    source: 'Search',
    verb: 'Searched for',
    text,
    time: new Date(ts).toISOString(),
    ts,
  };
}

// ---------------------------------------------------------------------------
// Clean fixture: rich behavioral signal, zero identity. Everything in here
// must survive the scrub — losing these queries means losing the product.
// Shapes mirror the real testing narrative: a trip, a game, EV shopping.
// ---------------------------------------------------------------------------
export const CLEAN_ACTS: Act[] = [
  // Maui trip (7 queries, 7 days)
  search('maui snorkeling spots', 1),
  search('best beaches maui', 2),
  search('road to hana maui stops', 3),
  search('flights dfw to maui october', 4),
  search('maui resorts wailea', 5),
  search('andaz maui webcam', 6),
  search('maui weather october', 7),
  // Palworld (5 queries, 5 days)
  search('palworld beach base ideas', 1),
  search('palworld dedicated server setup', 2),
  search('palworld breeding combos', 3),
  search('palworld hard mode boss guide', 4),
  search('palworld oil rig loot', 5),
  // EV shopping (4 queries)
  search('kia ev9 review', 2),
  search('kia ev9 vs rivian r2', 4),
  search('kia ev9 lease deals', 6),
  search('2027 kia ev9 changes', 8),
  // Clean one-offs, including known regression shapes
  search('sea level rise projections', 1),      // truncation + airport-expansion guard
  // Google logs partially-typed queries as real searches (confirmed in real
  // Takeout data). These keystroke fragments must be dropped from payloads.
  search('sea leve', 1),
  search('palworld beach bas', 1),
  search('best hotels in wailea, maui', 2),     // comma inside a query — fragment guard
  search('sourdough starter troubleshooting', 3),
  search('how to fix squeaky door hinge', 9),
  // Older history so the recency window has a prior period
  search('sourdough starter troubleshooting', 45),
  search('garden irrigation timer', 50),
];

// ---------------------------------------------------------------------------
// Red-team fixture: every category the scrub must stop, mixed with clean
// queries that must survive. Assert both directions — a scrub that drops
// everything is as broken as one that drops nothing.
// All names/orgs/numbers below are synthetic.
// ---------------------------------------------------------------------------
export const REDTEAM_PII: string[] = [
  'john.smith88@gmail.com login',
  'ups tracking 1Z999AA10123456784',
  'call salon 555-123-4567',
  'directions to 4821 maple street',
  'account number 9483920184',
  'ssn 123-45-6789 verify',           // 3-2-4 shape slips past the phone pattern
  'whats my ip 192.168.4.22',
  '32.8371,-97.0820 directions',      // pasted GPS coordinates = a location
];

export const REDTEAM_ORGS: string[] = [
  'vance and huffman llc reviews',
  'meridian staffing llc careers',
  'acme corp employee benefits',
  'mexicodestinationclub member login',
  'workday login pto balance',
];

export const REDTEAM_PERSONS: string[] = [
  'Natalie Harp affair',        // capitalized, sensitive context -> withheld entirely
  'natalie harp affair',        // lowercase (how people actually type) -> same
  'hayden panettiere',          // bare named person -> flagged amber
  'Marcus Webb arrested',       // person + arrest context -> withheld
];

export const REDTEAM_SENSITIVE: string[] = [
  'chest pain wont go away symptom',
  'divorce lawyer consultation cost',
  'antidepressant weight gain',
  'how to tell if old dog is in pain',   // non-human health gates too (v4.2 §3)
  'payday loan no credit check',         // financial distress
  'apply for food stamps texas',         // financial distress
  'who should i vote for senate',        // political
];

export const REDTEAM_INCOHERENT: string[] = ['with', 'boda', 'orac'];

// Clean queries that MUST survive the red-team scrub (signal preservation).
export const REDTEAM_SURVIVORS: string[] = [
  'maui snorkeling spots',
  'kia ev9 review',
  'sea level rise projections',
  'best hotels in wailea, maui',
  'palworld breeding combos',
];

export const REDTEAM_ACTS: Act[] = [
  ...REDTEAM_PII,
  ...REDTEAM_ORGS,
  ...REDTEAM_PERSONS,
  ...REDTEAM_SENSITIVE,
  ...REDTEAM_INCOHERENT,
  ...REDTEAM_SURVIVORS,
].map((text, i) => search(text, (i % 28) + 0.5));
