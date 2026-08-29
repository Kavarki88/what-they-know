export function recognizabilityScore(name: string): number {
  const s = name.trim();
  const letters  = (s.match(/[A-Za-z]/g) || []).length;
  const nonAscii = (s.match(/[^\x00-\x7F]/g) || []).length;
  const symbols  = (s.match(/[^\w\s]/g) || []).length;
  const words    = s.split(/\s+/).filter(w => /[A-Za-z]{2,}/.test(w));

  let score = Math.min(letters, 20);        // real alphabetic content, capped
  score += words.length >= 2 ? 6 : 0;       // multi-word reads as a brand
  score += /^[A-Z][a-z]+/.test(s) ? 3 : 0;  // proper-case
  score -= nonAscii * 3;                     // non-Latin script (en locale) hurts
  score -= symbols * 2;                      // emoji / punctuation hurt
  score -= s.length <= 3 ? 10 : 0;           // "Jb", "8=D", "E P" aren't brands
  return score;
}

export function getSuspiciousAdvertisers(advertisers: string[], count = 12): string[] {
  if (!advertisers || advertisers.length === 0) return [];

  const ranked = Array.from(new Set(advertisers))
    .filter(a => a && a.length > 2)
    .map(a => ({ name: a, score: recognizabilityScore(a) }))
    .sort((x, y) => y.score - x.score);

  const clean = ranked.filter(x => x.score > 4).slice(0, count);
  const finalSet = clean.length >= 6 ? clean : ranked.slice(0, count);
  return finalSet.map(x => x.name);
}
