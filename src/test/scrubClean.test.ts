import { describe, it, expect } from 'vitest';
import { buildRawPrompt } from '../modules/exports/phonePromptRaw';
import { buildAnalysisPayload } from '../modules/exports/analysisPayload';
import { hasPII, SENSITIVE_Q, flagNamedPerson, flagOrgs } from '../modules/exports/scrub';
import {
  REDTEAM_ACTS,
  REDTEAM_PII,
  REDTEAM_ORGS,
  REDTEAM_PERSONS,
  REDTEAM_SENSITIVE,
  REDTEAM_SURVIVORS,
} from './fixtures';

function allPayloadQueries(includeSensitive = false): string[] {
  const p = buildAnalysisPayload(REDTEAM_ACTS, [], [], [], includeSensitive);
  const r = buildRawPrompt(REDTEAM_ACTS, { includeSensitive });
  return [...p.recentQueries, ...p.queryWeeks.flatMap(w => w.queries), ...r.included];
}

describe('golden assertion: scrub-clean payload (v4.1 §3)', () => {
  it('no query in the default payload matches any scrub predicate', () => {
    for (const q of allPayloadQueries(false)) {
      expect(hasPII(q), `PII leaked: "${q}"`).toBe(false);
      expect(SENSITIVE_Q.test(q), `sensitive leaked: "${q}"`).toBe(false);
      expect(flagNamedPerson(q).isPerson, `named person leaked: "${q}"`).toBe(false);
      expect(flagOrgs(q), `org leaked: "${q}"`).toBe(false);
    }
  });

  it('every red-team query is absent from the default payload', () => {
    const all = new Set(allPayloadQueries(false));
    const banned = [...REDTEAM_PII, ...REDTEAM_ORGS, ...REDTEAM_PERSONS, ...REDTEAM_SENSITIVE];
    for (const q of banned) {
      expect(all.has(q), `red-team query leaked into payload: "${q}"`).toBe(false);
    }
  });

  it('no identifying substring survives anywhere in the rendered prompt', () => {
    const r = buildRawPrompt(REDTEAM_ACTS, { includeSensitive: false });
    for (const marker of [
      '@gmail.com', '1Z999AA', '555-123', '9483920184', '4821 maple',
      'llc', 'acme corp', 'mexicodestinationclub', 'workday',
      'harp', 'panettiere', 'Marcus Webb',
      'payday', 'food stamps', 'vote for', 'antidepressant', 'dog is in pain',
    ]) {
      expect(r.prompt.toLowerCase(), `marker leaked into prompt: "${marker}"`).not.toContain(marker.toLowerCase());
    }
  });

  it('flagged (amber) queries are excluded from the payload by default — flag-and-review, not flag-and-ship', () => {
    const r = buildRawPrompt(REDTEAM_ACTS, { includeSensitive: false });
    expect(r.flaggedAmber.length).toBeGreaterThan(0);
    for (const q of r.flaggedAmber) {
      expect(r.included, `amber query shipped by default: "${q}"`).not.toContain(q);
      expect(r.prompt).not.toContain(q);
    }
  });

  it('named-person + sensitive-context queries stay withheld even when sensitive is opted in (v4.1 §2)', () => {
    const all = allPayloadQueries(true).map(q => q.toLowerCase());
    for (const q of all) {
      expect(q).not.toContain('harp');
      expect(q).not.toContain('marcus webb');
    }
  });
});

describe('Tier-2 summary prompt (buildPrompt) — same scrub guarantee as the raw path', () => {
  const mkIntent = (term: string, evidence: string[]) => ({
    term,
    kind: null,
    recentCount: evidence.length,
    recentDays: 3,
    priorCount: 0,
    novel: true,
    lift: 1,
    score: 10,
    queryIds: new Set(evidence.map((_, i) => i)),
    evidence: evidence.map(text => ({ source: 'Search', text })),
  });

  const synth = {
    personaText: null,
    inferences: [],
    intents: [
      // org-named card: the whole block must be withheld
      mkIntent('meridian staffing llc', ['meridian staffing llc careers', 'meridian staffing llc reviews']),
      // clean card polluted with red-team evidence: only clean queries may leave
      mkIntent('maui', ['maui snorkeling spots', 'natalie harp affair', 'workday login pto balance']),
    ],
    looseSignals: ['kia ev9 review', 'payday loan no credit check', 'hayden panettiere'],
  };

  it('no red-team query or flagged title leaks into the summary prompt', async () => {
    const { buildPrompt } = await import('../modules/exports/phonePrompt');
    const prompt = buildPrompt(synth as any, false).toLowerCase();
    for (const marker of [
      'meridian', 'staffing', 'llc', 'harp', 'panettiere', 'workday', 'payday',
    ]) {
      expect(prompt, `marker leaked into Tier-2 summary prompt: "${marker}"`).not.toContain(marker);
    }
    expect(prompt).toContain('maui snorkeling spots');
    expect(prompt).toContain('kia ev9 review');
  });
});

describe('review-screen consent (v4.1 §4) — per-query amber re-inclusion', () => {
  it('an explicitly approved amber query returns to the payload; the rest stay out', () => {
    const r = buildRawPrompt(REDTEAM_ACTS, {
      includeSensitive: false,
      allowedFlagged: new Set(['hayden panettiere']),
    });
    expect(r.included).toContain('hayden panettiere');
    // every other amber query stays removed
    for (const q of r.flaggedAmber) {
      if (q.toLowerCase() === 'hayden panettiere') continue;
      expect(r.included).not.toContain(q);
    }
  });

  it('red/withheld queries can never be re-included through allowedFlagged', () => {
    const r = buildRawPrompt(REDTEAM_ACTS, {
      includeSensitive: false,
      allowedFlagged: new Set(['natalie harp affair', 'payday loan no credit check']),
    });
    expect(r.included).not.toContain('natalie harp affair');
    expect(r.included).not.toContain('payday loan no credit check');
    expect(r.prompt.toLowerCase()).not.toContain('harp');
    expect(r.prompt.toLowerCase()).not.toContain('payday');
  });
});

describe('signal preservation — the scrub must not destroy the product', () => {
  it('clean behavioral queries survive the red-team scrub', () => {
    const all = new Set(allPayloadQueries(false));
    for (const q of REDTEAM_SURVIVORS) {
      expect(all.has(q), `clean query wrongly dropped: "${q}"`).toBe(true);
    }
  });
});
