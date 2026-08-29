import { describe, it, expect } from 'vitest';
import { buildNarrative, hasNarrative, modelNarrativeToSegments, personalness, pickPersonalAdvertisers, type NarrativeSegment } from '../modules/exports/narrative';
import type { TermIntent } from '../modules/exports/intent';

function intent(term: string, kind: string | null, over: Partial<TermIntent> = {}): TermIntent {
  return {
    term, kind, recentCount: 40, recentDays: 4, priorCount: 0, novel: false,
    lift: 30, score: 100, queryIds: new Set(), evidence: [], isTrip: /trip/.test(kind || ''),
    ...over,
  };
}

const text = (seg: NarrativeSegment[]) => seg.map(s => typeof s === 'string' ? s : s.text).join('');
const spans = (seg: NarrativeSegment[]) => seg.filter((s): s is Exclude<NarrativeSegment, string> => typeof s !== 'string');

describe('buildNarrative — the narrative hero', () => {
  it('LEADS with the active plan, then identity, and ends on the exposure punch', () => {
    const seg = buildNarrative({
      topIntents: [
        intent('maui', 'planning a trip', { recentCount: 53, recentDays: 2, lift: 1865 }),
        intent('gulf shores', 'planning a trip', { recentCount: 17, recentDays: 3, lift: 155 }),
        intent('lucid', 'car shopping', { recentCount: 20, recentDays: 4, lift: 40 }),
        intent('palworld', 'deep in gaming research', { recentCount: 150 }),
      ],
      interests: ['Foodie / home cook'],
      homeMetro: 'Dallas',
      travelsOften: true,
      demographics: ['college-educated', 'upper-middle income', 'single'],
      piiCount: 3212,
      advertiserCount: 20344,
    });
    const t = text(seg);
    // strongest trip leads; second trip subordinated; the distinct non-trip
    // plan (Lucid) added as a new facet, not a co-equal blur
    expect(t).toContain('Right now, you’re planning a Maui trip');
    expect(t).toContain('with a Gulf Shores trip warming up behind it');
    expect(t).toContain('shopping for a Lucid');    // the distinct purchase facet
    expect(t.indexOf('Maui trip')).toBeLessThan(t.indexOf('Gulf Shores'));
    expect(t.indexOf('Gulf Shores')).toBeLessThan(t.indexOf('Lucid'));
    expect(t.indexOf('Maui trip')).toBeLessThan(t.indexOf('Dallas-area foodie'));
    expect(t).toContain('deep into Palworld');
    expect(t).toContain('To an advertiser');
    expect(t).toContain('3,212 personal identifiers');
    expect(t).toContain('20,344 companies that uploaded your contact info to Meta');
    // causal, provable close
    expect(t).toContain('every one found and shown to you right here on your device');
    expect(t).toContain('refresh this page and it’s all gone');

    const cats = spans(seg).map(s => s.category);
    expect(cats[0]).toBe('intent');
    expect(cats[cats.length - 1]).toBe('privacy');
    const palworld = spans(seg).find(s => s.text.includes('Palworld'));
    expect(palworld!.category).toBe('identity');
  });

  it('FIX-1: the habit facet is the STRONGEST non-plan by salience, not the first (Palworld > Amazon)', () => {
    const seg = buildNarrative({
      topIntents: [
        // thin but recent — "recently looking into"; must NOT win the habit slot
        intent('amazon', null, { recentCount: 26, recentDays: 7, lift: 8 }),
        // deep and sustained — "actively planning"; the true habit
        intent('palworld', 'deep in gaming research', { recentCount: 150, recentDays: 24, lift: 30 }),
      ],
      interests: [],
      demographics: [],
      piiCount: 10,
    });
    const t = text(seg);
    expect(t).toContain('deep into Palworld'); // strongest signal leads the identity facet
    expect(t).not.toContain('Amazon');         // the thin-but-recent intent stays a card, not a headline
  });

  it('kills repetition: an interest that restates travel is dropped (no "traveler who travels often")', () => {
    const seg = buildNarrative({
      topIntents: [intent('maui', 'planning a trip')],
      interests: ['Frequent traveler', 'Foodie / home cook'], // traveler must be skipped
      homeMetro: 'Dallas',
      travelsOften: true,
      demographics: [],
      piiCount: 10,
    });
    const t = text(seg).toLowerCase();
    expect(t).not.toContain('traveler who travels often');
    expect(t).not.toContain('frequent traveler');
    expect(t).toContain('foodie');            // fell through to the distinct interest
  });

  it('OMITS the demographics clause when there is no specific value (anti-horoscope)', () => {
    const seg = buildNarrative({
      topIntents: [intent('maui', 'planning a trip')],
      interests: ['Gamer'],
      demographics: [],           // no Meta
      piiCount: 100,
    });
    const t = text(seg);
    expect(t).not.toContain('To an advertiser');
    // still has the intent + exposure
    expect(t).toContain('Maui trip');
    expect(t).toContain('100 personal identifiers');
  });

  it('produces spans that target real section ids', () => {
    const seg = buildNarrative({
      topIntents: [intent('maui', 'planning a trip')],
      interests: ['Foodie'], demographics: ['single'], piiCount: 50,
    });
    const targets = spans(seg).map(s => s.target);
    expect(targets).toContain('section-intents');
    expect(targets).toContain('section-pii');
    expect(targets).toContain('section-privacy');
    expect(targets.every(t => /^section-/.test(t))).toBe(true);
  });

  it('hasNarrative is false when there is no intent or identity signal', () => {
    const seg = buildNarrative({ topIntents: [], demographics: [], piiCount: 9 });
    expect(hasNarrative(seg)).toBe(false);
  });

  it('intent phrasing reads naturally per kind', () => {
    expect(text(buildNarrative({ topIntents: [intent('palworld', 'deep in gaming research')], demographics: [], piiCount: 1 }))).toContain('deep into Palworld');
    expect(text(buildNarrative({ topIntents: [intent('lucid', 'car shopping')], demographics: [], piiCount: 1 }))).toContain('shopping for a Lucid');
  });
});

describe('FIX-3: personal advertiser names in the exposure clause', () => {
  it('scores personal/niche names above generic brands', () => {
    expect(personalness('Rooted Rhythm Therapy and Parent Coaching')).toBeGreaterThan(personalness('Amazon'));
    expect(personalness('Bolster McKinley Photography')).toBeGreaterThan(0);
    expect(personalness('Amazon')).toBe(0);
    expect(personalness('Walmart Inc')).toBe(0);
  });

  it('never headlines a genuinely sensitive advertiser (duty of care), but keeps benign ones', () => {
    const picked = pickPersonalAdvertisers([
      'Rooted Rhythm Therapy and Parent Coaching', // benign personal service — keep
      'Dallas Addiction Recovery Center',          // sensitive — drop
      'North Texas Fertility Clinic',              // sensitive — drop
      'Freedom Debt Relief',                       // sensitive — drop
      'Bolster McKinley Photography',              // benign — keep
    ]);
    expect(picked).toContain('Rooted Rhythm Therapy and Parent Coaching');
    expect(picked).toContain('Bolster McKinley Photography');
    expect(picked.join('|')).not.toMatch(/addiction|recovery|fertility|debt relief/i);
  });

  it('picks the top personal names, dedups, and drops zero-score brands', () => {
    const picked = pickPersonalAdvertisers([
      'Amazon', 'Google', 'Walmart',
      'Rooted Rhythm Therapy and Parent Coaching',
      'Bolster McKinley Photography',
      'Wiley University Services',
      'Bolster McKinley Photography', // dup
    ]);
    expect(picked[0]).toBe('Rooted Rhythm Therapy and Parent Coaching'); // highest personalness
    expect(picked).not.toContain('Amazon');
    expect(new Set(picked).size).toBe(picked.length); // no dups
  });

  it('surfaces the names beside the advertiser count in the paragraph', () => {
    const seg = buildNarrative({
      topIntents: [intent('maui', 'planning a trip')],
      demographics: [], piiCount: 100, advertiserCount: 20344,
      advertiserNames: ['Rooted Rhythm Therapy and Parent Coaching', 'Bolster McKinley Photography'],
    });
    const t = text(seg);
    expect(t).toContain('20,344 companies that uploaded your contact info to Meta');
    expect(t).toContain('including Rooted Rhythm Therapy and Parent Coaching, Bolster McKinley Photography');
  });
});

describe('modelNarrativeToSegments — Tier-3 model-written narrative (§3)', () => {
  const narrative = "You're a Dallas foodie planning a Maui trip, and your searches leaked 3,212 identifiers that never left this browser.";

  it('splits the paragraph into text + spans and derives targets from category', () => {
    const seg = modelNarrativeToSegments(narrative, [
      { text: 'Dallas foodie', category: 'identity' },
      { text: 'planning a Maui trip', category: 'intent' },
      { text: '3,212 identifiers', category: 'exposure' },
      { text: 'never left this browser', category: 'privacy' },
    ]);
    // reconstructs the full text losslessly
    expect(text(seg)).toBe(narrative);
    const s = spans(seg);
    expect(s.find(x => x.text === 'planning a Maui trip')!.target).toBe('section-intents');
    expect(s.find(x => x.text === 'Dallas foodie')!.target).toBe('section-traits');
    expect(s.find(x => x.text === '3,212 identifiers')!.target).toBe('section-pii');
    expect(s.find(x => x.text === 'never left this browser')!.target).toBe('section-privacy');
  });

  it('drops spans whose text is not found and keeps order', () => {
    const seg = modelNarrativeToSegments(narrative, [
      { text: 'planning a Maui trip', category: 'intent' },
      { text: 'not in the text at all', category: 'identity' },
    ]);
    expect(text(seg)).toBe(narrative);            // still lossless
    expect(spans(seg).map(s => s.text)).toEqual(['planning a Maui trip']);
  });

  it('handles overlapping spans by skipping the later one', () => {
    const seg = modelNarrativeToSegments(narrative, [
      { text: 'Maui trip', category: 'intent' },
      { text: 'planning a Maui trip', category: 'intent' }, // overlaps the first
    ]);
    expect(text(seg)).toBe(narrative);
    // exactly one span survives (no double-render of the overlap)
    expect(spans(seg).length).toBe(1);
  });
});
