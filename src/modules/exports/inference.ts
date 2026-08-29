import type { Act } from './myActivity';

interface Category {
  label: string;
  re: RegExp;
  sensitive?: boolean;
}

export const CATEGORIES: Category[] = [
  { label: 'Home renovation / new build', re: /weekley|home ?builder|contractor|remodel|permanent outdoor|flooring|countertop|\b\d{1,5}\s+\w+\s+(way|lane|dr|drive|st|court)\b/i },
  { label: 'Premium retail shopper',      re: /williams.?sonoma|lululemon|nordstrom|minted|pottery ?barn|crate.?barrel|anthropologie/i },
  { label: 'Fitness enthusiast',          re: /peloton|strava|marathon|dumbbell|lifting|strengthfinder|gym|protein/i },
  { label: 'Sports bettor',               re: /draftkings|fanduel|parlay|sportsbook|betting odds|\bspread\b/i },
  { label: 'Frequent traveler',           re: /hyatt|marriott|hilton|adolphus|airbnb|flights? to|hotels? in|boarding pass|tsa/i },
  { label: 'Foodie / home cook',          re: /recipe|sous ?vide|smoker|traeger|restaurant|reservation|michelin/i },
  { label: 'Investor / personal finance', re: /brokerage|etf|dividend|401k|roth|mortgage rate|fidelity|vanguard/i },
  { label: 'Gamer',                       re: /steam|xbox|playstation|nintendo|twitch|\bfps\b|speedrun/i },
  { label: 'Developer / technical',       re: /github|stack ?overflow|python|javascript|api|docker|kubernetes/i },
  { label: 'Personality / self-reflection', re: /enneagram|16personalities|myers.?briggs|personality type/i },
  { label: 'Parent / family',             re: /diaper|stroller|pediatric|school district|kids|toddler|nursery/i },
  { label: 'Health & medical',            re: /symptom|diagnosis|clinic|prescription|allergy|flu|dosage|side effects/i, sensitive: true },
  { label: 'Political lean',              re: /\b(democrat|republican|conservative|progressive|maga|abortion|gun control)\b/i, sensitive: true },
];

export interface Inference {
  label: string;
  count: number;
  sensitive: boolean;
  bySource: Record<string, number>;
  matchedHits: Act[];
  evidence: { source: string; text: string; time?: string }[];
}

export function runInference(acts: Act[]): Inference[] {
  return CATEGORIES.map(c => {
    const hits = acts
      .filter(a => c.re.test(a.text) || (a.channel && c.re.test(a.channel)))
      .sort((x, y) => (y.ts ?? 0) - (x.ts ?? 0));

    const bySource: Record<string, number> = {};
    for (const h of hits) bySource[h.source] = (bySource[h.source] ?? 0) + 1;

    return {
      label: c.label,
      count: hits.length,
      sensitive: !!c.sensitive,
      bySource,
      matchedHits: hits,
      evidence: dedupeEvidence(hits).slice(0, 6).map(h => ({ source: h.source, text: h.text, time: h.time })),
    };
  })
  .filter(i => i.count >= (i.sensitive ? 8 : 5))
  .sort((a, b) => b.count - a.count);
}

function dedupeEvidence(hits: Act[]): Act[] {
  const seen = new Set<string>();
  const out: Act[] = [];
  for (const h of hits) {
    const k = h.text.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      out.push(h);
    }
  }
  return out;
}
