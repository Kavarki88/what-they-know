import type { Bucket } from './types';

// Word boundaries are load-bearing here: an early version used bare substrings
// like `age`, which matched "explorePAGE", "socialmediamanAGErs", and
// "marketing aGEncy", misfiling interest topics as age demographics. Every
// pattern below must not fire on an unrelated word that merely contains it.
const INFERENCE_PATTERNS: [RegExp, string][] = [
  [/household income|\bincome:/i,                                                    'income'],
  [/education level|college[- ]?educated|\b(bachelor|master|associate|doctorate)(['’]?s)?\s+degree\b|\bphd\b|\bmba\b/i, 'education'],
  // Real Meta relationship demographics are prefixed ("Relationship status: X").
  // Bare "single"/"married" are interest hashtags — excluded so they don't
  // collide with the real value (the "single + married" contradiction).
  [/relationship status|in a relationship|\bdivorced\b|\bwidowed\b/i,                'relationship'],
  [/\bparents?\b|\bexpecting\b|new parent|\bkids\b|\bchildren\b|\bparenting\b/i,       'family'],
  [/\bhomeowner\b|\brenter\b|home ownership/i,                                        'housing'],
  [/frequent (international )?travel|\btraveler/i,                                    'travel'],
  [/engaged shoppers|\bin[- ]?market\b|likely to (buy|purchase|shop)/i,               'in_market'],
  [/\bage\b|age range|age group|\bgeneration\b|baby boomer|millennial|\bgen[ -]?z\b/i, 'age'],
  [/\bbirthday\b|born in/i,                                                           'birthday'],
  [/\bemployer\b|\bjob title\b|works? (at|in)\b|employed (at|by)/i,                    'employment'],
];

const DEVICE_PATTERNS = [/facebook access/i, /\bdevice\b|smartphone|tablet|wi-?fi|network type/i, /page admin/i];

export function classify(label: string): { bucket: Bucket; kind?: string } {
  if (!label) return { bucket: 'enumeration' };
  if (DEVICE_PATTERNS.some(re => re.test(label))) return { bucket: 'device' };
  for (const [re, kind] of INFERENCE_PATTERNS) {
    if (re.test(label)) return { bucket: 'inference', kind };
  }
  return { bucket: 'enumeration' };
}

// Demographics that are single-valued — you have one relationship status, one
// income band, one age. When Meta emits duplicates/contradictions, keep one.
export const SINGLE_VALUED_KINDS = new Set(['income', 'education', 'relationship', 'age', 'birthday', 'housing', 'travel']);
