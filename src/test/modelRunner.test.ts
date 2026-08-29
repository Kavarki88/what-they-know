import { describe, it, expect } from 'vitest';
import { parseModelResponse, buildSystemPrompt, PROVIDER_DEFAULTS } from '../modules/exports/modelRunner';

const VALID = {
  intents: [{ label: 'Maui trip', stage: 'late', evidence: ['flights to maui'], prediction: 'book flights', adsToExpect: ['travel insurance'] }],
  persona: 'A traveler',
  hiddenInferences: ['combo'],
  phoneListeningExplanation: 'predicted from searches',
  confidence: 'these are inferences, not certainties',
};

describe('parseModelResponse — Tier 3 JSON contract (v4.0 §5.2)', () => {
  it('parses a clean JSON object', () => {
    const r = parseModelResponse(JSON.stringify(VALID));
    expect(r.intents).toHaveLength(1);
    expect(r.intents[0].label).toBe('Maui trip');
    expect(r.persona).toBe('A traveler');
  });

  it('strips markdown fences', () => {
    const r = parseModelResponse('```json\n' + JSON.stringify(VALID) + '\n```');
    expect(r.intents).toHaveLength(1);
  });

  it('extracts the JSON object out of surrounding prose', () => {
    const r = parseModelResponse('Here is the analysis you asked for:\n' + JSON.stringify(VALID) + '\nLet me know if you need more.');
    expect(r.persona).toBe('A traveler');
  });

  it('fills safe defaults for missing fields', () => {
    const r = parseModelResponse('{"persona": "someone"}');
    expect(r.intents).toEqual([]);
    expect(r.confidence).toContain('not certainties');
    expect(r.narrative).toBeUndefined();
  });

  it('surfaces the model-written narrative + spans, keeping only verbatim/valid spans', () => {
    const r = parseModelResponse(JSON.stringify({
      ...VALID,
      narrative: "You're planning a Maui trip and it all stayed local.",
      narrativeSpans: [
        { text: 'planning a Maui trip', category: 'intent' },   // valid + verbatim
        { text: 'not present', category: 'identity' },          // dropped: not in narrative
        { text: 'stayed local', category: 'bogus' },            // dropped: bad category
      ],
    }));
    expect(r.narrative).toContain('Maui trip');
    expect(r.narrativeSpans).toHaveLength(1);
    expect(r.narrativeSpans![0].text).toBe('planning a Maui trip');
  });

  it('throws a clear error when there is no JSON at all', () => {
    expect(() => parseModelResponse('I cannot analyze this.')).toThrow(/no JSON object/);
  });
});

describe('Tier 3 provider config', () => {
  it('supports all three BYOK providers with Anthropic as privacy-preferred first', () => {
    expect(Object.keys(PROVIDER_DEFAULTS)).toEqual(['anthropic', 'openai', 'gemini']);
    expect(PROVIDER_DEFAULTS.anthropic.model).toBe('claude-opus-5');
    expect(PROVIDER_DEFAULTS.anthropic.label.toLowerCase()).toContain('zdr');
  });

  it('system prompt pins the JSON output contract and the honest framing', () => {
    const p = buildSystemPrompt();
    expect(p).toContain('"intents"');
    expect(p).toContain('"phoneListeningExplanation"');
    expect(p).toContain('not certainties');
  });
});
