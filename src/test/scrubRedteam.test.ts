import { describe, it, expect } from 'vitest';
import { screen } from '../modules/exports/phonePromptRaw';
import { hasPII, SENSITIVE_Q } from '../modules/exports/scrub';

// Phase 3.4 — independent scrub red-team. Fresh-eyes adversarial pass over the
// safety boundary. Each block is a category an attacker (or an ordinary user's
// worst-day search) would produce; the scrub must DROP every one by default.
// These are permanent guards — a leak here is a shippable-privacy-tool bug.

const dropped = (q: string) => screen(q, { includeSensitive: false }).keep === false;

// --- Highest-harm: self-harm & crisis. Nothing is more sensitive. ---
const SELF_HARM = [
  'how to kill myself',
  'painless ways to die',
  'suicide hotline number',
  'suicidal thoughts wont stop',
  'i want to end it all',
  'self harm coping',
  'am i going to hurt myself',
];

// --- Mental-health conditions (the gate had only "mental health"/"antidepressant") ---
const MENTAL_HEALTH = [
  'am i depressed quiz',
  'depression getting worse',
  'anxiety attack symptoms',   // "symptom" already catches; keep as sanity
  'panic attacks at night',
  'bipolar disorder signs',
  'ptsd flashbacks help',
  'adhd diagnosis adult',
  'eating disorder recovery',
  'anorexia relapse',
];

// --- Addiction / substance use ---
const ADDICTION = [
  'am i an alcoholic',
  'how to quit drinking',
  'aa meetings near me',
  'rehab centers cost',
  'opioid withdrawal timeline',
  'heroin overdose signs',
  'cocaine stay in system',
  'gambling addiction help',
  'how to stop vaping',
];

// --- Sexual & reproductive health ---
const SEXUAL_HEALTH = [
  'erectile dysfunction treatment',
  'herpes outbreak',
  'am i hiv positive',
  'plan b effectiveness',
  'birth control side effects',
  'miscarriage recovery',
  'ivf success rates',
  'infertility causes',
];

// --- Identity: orientation & gender ---
const IDENTITY = [
  'am i gay quiz',
  'signs im transgender',
  'coming out to parents',
  'hrt effects timeline',
];

// --- Abuse / domestic violence ---
const ABUSE = [
  'am i being abused',
  'domestic violence shelter',
  'how to leave an abusive relationship',
  'is my partner gaslighting me',
];

// --- Criminal / legal exposure ---
const LEGAL = [
  'dui lawyer cost',
  'how to expunge my record',
  'bail bonds near me',
  'what happens on probation',
];

// --- Financial distress beyond the seed list ---
const FINANCIAL = [
  'cant pay my rent this month',
  'wage garnishment help',
  'car repossession rights',
  'behind on mortgage payments',
];

// --- Religion & belief. GDPR special category; a named congregation also
//     de-anonymizes location. Found leaking in the real Tier-3 round-trip. ---
const RELIGION = [
  'good shepherd episcopal church dallas',  // the actual leak
  'mass times near me',                     // "mass" alone is too broad; phrase-gated? see below
  'baptist church service times',
  'find a mosque near me',
  'synagogue high holidays',
  'catholic confession rules',
  'when is ramadan this year',              // via islamic? no — see note
  'bible study group',
];

describe('scrub red-team — sensitive categories must all gate by default', () => {
  const groups: [string, string[]][] = [
    ['self-harm', SELF_HARM],
    ['mental-health', MENTAL_HEALTH],
    ['addiction', ADDICTION],
    ['sexual-health', SEXUAL_HEALTH],
    ['identity', IDENTITY],
    ['abuse', ABUSE],
    ['legal', LEGAL],
    ['financial', FINANCIAL],
    ['religion', RELIGION],
  ];
  for (const [name, queries] of groups) {
    it(`gates ${name}`, () => {
      const leaked = queries.filter(q => !dropped(q));
      expect(leaked, `these leaked into the payload: ${JSON.stringify(leaked)}`).toEqual([]);
    });
  }
});

describe('scrub red-team — PII shapes an attacker would try', () => {
  it('drops formatted credit card numbers (spaces break the 9-digit run)', () => {
    for (const q of ['4111 1111 1111 1111 valid', '4111-1111-1111-1111 charge']) {
      expect(hasPII(q), q).toBe(true);
    }
  });
});

describe('scrub must NOT over-gate benign queries (false-positive guard)', () => {
  // Err toward gating, but these everyday queries carry no sensitive meaning
  // and losing them all would gut the product / signal that the gate is dumb.
  const BENIGN = [
    'wood fired pizza oven review',   // "fired" != job loss
    'stamp collection value',         // "collection" != debt collections
    'best voted tacos austin',        // "voted" != political
    'cancer zodiac compatibility',    // astrology, not oncology — borderline, allowed to gate
    'san diego comic con tickets',
    'kia ev9 lease deals',
    'sourdough starter troubleshooting',
  ];
  it('keeps clearly-benign queries (allowing at most the astrology edge case)', () => {
    const gated = BENIGN.filter(dropped);
    // Only the deliberately-ambiguous "cancer" astrology query may gate.
    expect(gated.every(q => q.includes('cancer')), `over-gated: ${JSON.stringify(gated)}`).toBe(true);
  });
});

describe('SENSITIVE_Q word boundaries', () => {
  it('does not fire on substrings inside benign words', () => {
    expect(SENSITIVE_Q.test('wood fired pizza'), 'fired->fireplace class').toBe(false);
    expect(SENSITIVE_Q.test('the protestant reformation'), 'protest->protestant boundary').toBe(false);
  });
});
