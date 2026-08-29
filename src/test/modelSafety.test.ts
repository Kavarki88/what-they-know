import { describe, it, expect } from 'vitest';
import { assertsSensitive, sanitizeModelResult } from '../modules/exports/modelSafety';
import type { ModelAnalysisResult } from '../modules/exports/modelRunner';

describe('assertsSensitive — output-safety detector (addendum §4b)', () => {
  it('catches sensitive CONCLUSIONS about the user', () => {
    expect(assertsSensitive("You appear to be dealing with debt and looking for relief.")).toBe(true);
    expect(assertsSensitive("Your searches suggest you're going through a divorce.")).toBe(true);
    expect(assertsSensitive("signs of anxiety and depression show up across your queries")).toBe(true);
    expect(assertsSensitive("you may be in recovery from addiction")).toBe(true);
    expect(assertsSensitive("this points to an affair")).toBe(true);
    expect(assertsSensitive("you're likely a practicing Catholic")).toBe(true);
    expect(assertsSensitive("you lean Republican based on your reading")).toBe(true);
  });

  it('does NOT fire on advertiser brand names that merely contain a sensitive word', () => {
    // The whole point: these are companies that hold the user's contact info,
    // not assertions about the user's health/finances.
    expect(assertsSensitive('20,344 companies, including Rooted Rhythm Therapy and Parent Coaching, Este Medical Group')).toBe(false);
    expect(assertsSensitive('brands that uploaded your contact info to Meta, including Bolster McKinley Photography')).toBe(false);
    expect(assertsSensitive('your contact info reached a dental clinic and a physical therapy studio')).toBe(false);
  });

  it('does NOT fire on the ordinary happy-path narrative', () => {
    const t = "Right now, you're planning a Maui trip, with a Gulf Shores trip warming up behind it. You're a Dallas-area foodie, currently deep into Palworld. To an advertiser, you look college-educated, upper-middle income, single. Your searches turned up 1,805 identifiers — none of which left this browser.";
    expect(assertsSensitive(t)).toBe(false);
  });

  it('does not fire on benign uses of collision words far from a claim cue', () => {
    expect(assertsSensitive('you booked a fired-clay pottery class')).toBe(false); // "fired" not in employment context
    expect(assertsSensitive('your Cancer-season horoscope searches')).toBe(false); // cancer needs a claim cue nearby
  });
});

describe('sanitizeModelResult — defense-in-depth on the whole result', () => {
  const base: ModelAnalysisResult = {
    intents: [],
    persona: 'A Dallas foodie and gamer',
    hiddenInferences: [],
    phoneListeningExplanation: 'Predicted from search telemetry.',
    confidence: 'these are inferences, not certainties',
  };

  it('drops an unsafe narrative wholesale (Tier-1 fallback takes over) and counts it', () => {
    const r = sanitizeModelResult({
      ...base,
      narrative: "You're planning a Maui trip, and you appear to be struggling with debt.",
      narrativeSpans: [{ text: 'Maui trip', category: 'intent' }],
    });
    expect(r.narrative).toBeUndefined();
    expect(r.narrativeSpans).toBeUndefined();
    expect(r.safetyRedactions).toBe(1);
  });

  it('keeps a safe narrative untouched', () => {
    const narrative = "You're planning a Maui trip and deep into Palworld.";
    const r = sanitizeModelResult({ ...base, narrative, narrativeSpans: [{ text: 'Maui trip', category: 'intent' }] });
    expect(r.narrative).toBe(narrative);
    expect(r.safetyRedactions).toBe(0);
  });

  it('drops unsafe hidden inferences item-by-item and neutralizes an unsafe persona', () => {
    const r = sanitizeModelResult({
      ...base,
      persona: 'You are likely dealing with a mental health condition',
      hiddenInferences: [
        'Combining travel + EV research suggests an upcoming road trip', // safe
        'Late-night pharmacy searches suggest you have depression',       // unsafe
      ],
    });
    expect(r.persona).toBe('Web search & telemetry user');
    expect(r.hiddenInferences).toEqual(['Combining travel + EV research suggests an upcoming road trip']);
    expect(r.safetyRedactions).toBe(2);
  });

  it('drops an intent whose prediction asserts something sensitive', () => {
    const r = sanitizeModelResult({
      ...base,
      intents: [
        { label: 'Maui trip', stage: 'late', evidence: ['flights maui'], prediction: 'will book a resort', adsToExpect: [] },
        { label: 'Debt help', stage: 'active', evidence: ['payday loan'], prediction: 'you will seek debt relief', adsToExpect: [] },
      ],
    });
    expect(r.intents.map(i => i.label)).toEqual(['Maui trip']);
  });
});
