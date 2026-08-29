export type Bucket = 'inference' | 'enumeration' | 'device';

export interface ClassificationResult {
  bucket: Bucket;
  kind?: string;
}

const INFERENCE_PATTERNS: [RegExp, string][] = [
  [/household income|income:|top \d+%-\d+%/i,                          'income'],
  [/education level|bachelor|associate|degree|college/i,                'education'],
  [/relationship status|\bsingle\b|\bmarried\b|in a relationship|\bengaged\b/i, 'relationship'],
  [/parent|expecting|new parent|\bkids\b|\bchildren\b|family/i,         'family'],
  [/homeowner|renter|home ownership/i,                                   'housing'],
  [/frequent (international )?travel|traveler|travels/i,                'travel'],
  [/engaged shoppers|in.?market|likely to|potential|buyer/i,            'in_market'],
  [/generation|baby boomer|millennial|gen[ -]?z|age/i,                   'age'],
  [/birthday|born in/i,                                                  'birthday'],
  [/employer|\bindustry\b|\bjob title\b|works? (at|in)/i,                'employment'],
  [/health|medical|symptom|treatment|wellness|doctor|condition/i,        'health'],
];

const DEVICE_PATTERNS = [
  /facebook access/i,
  /device|smartphone|tablet|wi-?fi|network type/i,
  /page admin|page admins/i,
  /browser|operating system/i
];

export function classify(label: string): ClassificationResult {
  if (!label) return { bucket: 'enumeration' };

  if (DEVICE_PATTERNS.some(re => re.test(label))) {
    return { bucket: 'device' };
  }

  // Demote all-lowercase hashtags/concats without spaces (e.g. "socialmediamanagers", "explorepage", "bumblebopkids")
  if (/^[a-z0-9_]{4,}$/.test(label) && !/single|married|bachelor|associate|travel|income/i.test(label)) {
    return { bucket: 'enumeration' };
  }

  for (const [re, kind] of INFERENCE_PATTERNS) {
    if (re.test(label)) {
      return { bucket: 'inference', kind };
    }
  }

  return { bucket: 'enumeration' };
}
