import { dedupe } from '../../core/normalize';
import { splitFieldSoup, clean, isJunk } from '../../core/splitLabels';
import { classify, SINGLE_VALUED_KINDS } from '../../core/classify';

function decodeHtmlEntities(str: string): string {
  if (!str) return '';
  return str
    .replace(/&#0?39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#0?64;/g, '@')
    .trim();
}

type MetaFileType = 'advertisers' | 'offmeta' | 'categories' | 'interests' | 'locations';

// Strict path routing. Meta exports contain many HTML files (messages,
// followers, media, viewed posts…); scraping names indiscriminately pulled
// personal contacts — and the user's own name — into "advertisers". Only
// recognized data files are parsed, and each feeds exactly one bucket.
function metaFileType(path: string): MetaFileType | null {
  const p = path.toLowerCase();
  if (/advertisers_using_your_(activity|information)/.test(p)) return 'advertisers';
  if (/off[_-]?meta|off[_-]?facebook|apps[_-]?and[_-]?websites|your_activity_off/.test(p)) return 'offmeta';
  if (/other_categories_used_to_reach_you|ads_interests|categories_that/.test(p)) return 'categories';
  if (/interest_categories/.test(p)) return 'interests';
  if (/locations_of_interest|profile_based_in/.test(p)) return 'locations';
  return null;
}

// The advertisers file leads with a preamble sentence concatenated onto the
// first name; drop that and any obviously-non-name debris.
const ADV_PREAMBLE = /uploaded an audience|matched to your|advertisers (that|who) have/i;

// Instagram AI interests read "Interest…might be interested in X…Last updated…".
function extractInterest(v: string): string {
  const m = v.match(/interested in (.+?)(?:last updated|$)/i);
  return clean(m ? m[1] : v.replace(/^interest/i, ''));
}

function textCells(html: string): string[] {
  const out: string[] = [];
  // Instagram: values live in _a6-p divs.
  for (const m of html.matchAll(/<div[^>]*class="[^"]*_a6-p[^"]*"[^>]*>(.*?)<\/div>/gis)) {
    out.push(clean(decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ' '))));
  }
  return out;
}

// Facebook-style key/value table rows (kept for FB exports).
function tableRows(html: string): [string, string][] {
  const rows: [string, string][] = [];
  for (const m of html.matchAll(/<td[^>]*class="[^"]*_a6_q[^"]*"[^>]*>(.*?)<\/td>\s*<td[^>]*class="[^"]*_a6_r[^"]*"[^>]*>(.*?)<\/td>/gis)) {
    rows.push([
      clean(decodeHtmlEntities(m[1].replace(/<[^>]+>/g, ''))),
      clean(decodeHtmlEntities(m[2].replace(/<[^>]+>/g, ''))),
    ]);
  }
  return rows;
}

// The value part of a demographic label, normalized for comparison:
// "Relationship status: single" → "single"; "(US)" and punctuation dropped.
function normValue(display: string): string {
  const i = display.indexOf(':');
  return (i >= 0 ? display.slice(i + 1) : display)
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9 %-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const isSubset = (a: Set<string>, b: Set<string>): boolean => {
  for (const x of a) if (!b.has(x)) return false;
  return true;
};

// Resolve one single-valued kind's entries to a single honest inference, or
// null when advertisers genuinely DISAGREE. Two values are the SAME trait when
// one's tokens are a subset of the other's ("frequent travelers" ⊆ "frequent
// international travelers") — those collapse to the most specific. Two values
// that overlap in neither direction ("single" vs "married", "top 25-50%" vs
// "top 10-25%") are a real contradiction we refuse to assert.
export function resolveSingleValued(
  entries: { display: string; kind: string }[]
): { display: string; kind: string } | null {
  if (entries.length <= 1) return entries[0] ?? null;
  const groups: Set<string>[] = [];
  for (const e of entries) {
    const t = new Set(normValue(e.display).split(' ').filter(Boolean));
    if (!t.size) continue;
    const g = groups.find(x => isSubset(x, t) || isSubset(t, x));
    if (g) { for (const x of t) g.add(x); }  // same trait — widen the group
    else groups.push(t);
  }
  if (groups.length > 1) return null; // advertisers disagree → suppress
  return entries.reduce((a, b) => (b.display.length > a.display.length ? b : a));
}

export async function parseMeta(paths: string[], read: (p: string) => Promise<string>) {
  const rawLabels: string[] = [];
  const rawOffMeta: string[] = [];
  const rawAdvertisers: string[] = [];
  const rawLocations: string[] = [];

  for (const path of paths) {
    if (!/\.html?$/i.test(path)) continue;
    const type = metaFileType(path);
    if (!type) continue; // skip messages, followers, media, viewed history, etc.

    const html = await read(path);
    const cells = textCells(html);
    const rows = tableRows(html);

    if (type === 'advertisers') {
      for (const v of cells) {
        if (v.length < 2 || v.length > 60 || ADV_PREAMBLE.test(v)) continue;
        rawAdvertisers.push(v);
      }
      // FB-style Name rows in the advertisers file.
      for (const [k, v] of rows) {
        if ((k === 'Name' || k === 'Advertiser') && v && v.length < 60) rawAdvertisers.push(v);
      }
    } else if (type === 'offmeta') {
      for (const v of cells) if (v.length >= 2 && v.length < 120) rawOffMeta.push(v);
      for (const [k, v] of rows) if ((k === 'Name' || k === 'App Name' || k === 'Domain') && v) rawOffMeta.push(v);
    } else if (type === 'categories') {
      for (const v of cells) if (v.length >= 2 && v.length < 150) rawLabels.push(v);
      for (const [, v] of rows) if (v && v.length < 150) rawLabels.push(v);
    } else if (type === 'interests') {
      for (const v of cells) {
        const iv = extractInterest(v);
        if (iv.length >= 2 && iv.length < 100) rawLabels.push(iv);
      }
    } else if (type === 'locations') {
      for (const v of cells) if (v.length > 1 && v !== 'US' && !/^locationcountry/i.test(v)) rawLocations.push(v);
      for (const [k, v] of rows) if ((k === 'Location' || k === 'City' || k === 'Region') && v.length > 1 && v !== 'US') rawLocations.push(v);
    }
  }

  const cleaned = rawLabels.map(l => clean(splitFieldSoup(l))).filter(l => !isJunk(l));
  const rawInferences: { display: string; kind: string }[] = [];
  const topics: string[] = [];

  for (const label of cleaned) {
    const c = classify(label);
    if (c.bucket === 'inference' && c.kind) {
      rawInferences.push({ display: label, kind: c.kind });
    } else if (c.bucket === 'enumeration') {
      topics.push(label);
    }
    // 'device' bucket is dropped entirely.
  }

  // Resolve single-valued demographics honestly. The old rule "keep the
  // longest label" silently picked a winner when advertisers actually DISAGREE
  // — and advertiser disagreement is real ("single" from one, "married" from
  // another). Asserting one as fact is the data-quality failure that reads as
  // an unreliable horoscope. So: if a kind's entries are variants of the SAME
  // value ("frequent travelers" / "frequent international travelers"), keep the
  // most specific; if they carry genuinely CONTRADICTORY values, suppress the
  // kind entirely — we don't claim a demographic advertisers can't agree on.
  const inferences: { display: string; kind: string }[] = [];
  const byKind = new Map<string, { display: string; kind: string }[]>();
  for (const inf of rawInferences) {
    if (SINGLE_VALUED_KINDS.has(inf.kind)) {
      (byKind.get(inf.kind) ?? byKind.set(inf.kind, []).get(inf.kind)!).push(inf);
    } else {
      inferences.push(inf);
    }
  }
  for (const [, entries] of byKind) {
    const resolved = resolveSingleValued(entries);
    if (resolved) inferences.push(resolved);
    // contested → intentionally omitted (advertisers disagree; we don't assert)
  }

  const businesses = dedupe(rawOffMeta);
  const advertisers = dedupe(rawAdvertisers);

  return {
    source: 'meta' as const,
    businesses,
    advertisers,
    inferences,
    topicCount: cleaned.length,
    locationsOfInterest: dedupe(rawLocations).map(l => l.display)
  };
}
