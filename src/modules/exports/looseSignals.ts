import type { Act } from './myActivity';
import { scrub, SENSITIVE_Q } from './scrub';

export function looseSignals(
  acts: Act[],
  claimedQueryTexts: Set<string>,
  includeSensitive = false,
  windowDays = 30
): string[] {
  const withTime = acts.filter(a => a.ts).sort((a, b) => b.ts! - a.ts!);
  if (!withTime.length) return [];

  const now = withTime[0].ts!;
  const cutoff = now - windowDays * 86_400_000;

  const seen = new Set<string>();
  const out: string[] = [];

  for (const a of withTime) {
    if ((a.ts ?? 0) < cutoff) continue;
    if (a.source !== 'Search') continue;
    const cleanText = scrub(a.text);
    if (!cleanText) continue;

    const lower = cleanText.toLowerCase();
    if (claimedQueryTexts.has(lower) || seen.has(lower)) continue;
    if (!includeSensitive && SENSITIVE_Q.test(cleanText)) continue;

    seen.add(lower);
    out.push(cleanText);
    if (out.length >= 12) break;
  }

  return out;
}
