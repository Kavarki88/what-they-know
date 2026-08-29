import type { Entity } from '../../core/types';
import { fuzzyMerge } from '../../core/normalize';

export function recognizabilityScore(name: string): number {
  const s = name.trim();
  const letters  = (s.match(/[A-Za-z]/g) || []).length;
  const nonAscii = (s.match(/[^\x00-\x7F]/g) || []).length;
  const symbols  = (s.match(/[^\w\s]/g) || []).length;
  const words    = s.split(/\s+/).filter(w => /[A-Za-z]{2,}/.test(w));

  let score = Math.min(letters, 20);
  score += words.length >= 2 ? 6 : 0;
  score += /^[A-Z][a-z]+/.test(s) ? 3 : 0;
  score -= nonAscii * 3;
  score -= symbols * 2;
  score -= s.length <= 3 ? 10 : 0;
  return score;
}

export function showcase(pool: Entity[], unexpected?: (e: Entity) => boolean): Entity[] {
  const merged = fuzzyMerge(pool);
  const filterFn = unexpected ?? (() => true);
  const ranked = merged
    .filter(filterFn)
    .map(e => ({ e, score: recognizabilityScore(e.display) }))
    .sort((a, b) => b.score - a.score);

  const clean = ranked.filter(x => x.score > 4).slice(0, 12);
  return (clean.length >= 6 ? clean : ranked.slice(0, 12)).map(x => x.e);
}
