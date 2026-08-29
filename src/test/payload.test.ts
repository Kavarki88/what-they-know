import { describe, it, expect } from 'vitest';
import { buildRawPrompt } from '../modules/exports/phonePromptRaw';
import { buildAnalysisPayload } from '../modules/exports/analysisPayload';
import { CLEAN_ACTS, search } from './fixtures';

const inputTexts = new Set(CLEAN_ACTS.map(a => a.text));

describe('golden assertion: no fragments — every payload query is whole or absent', () => {
  it('buildRawPrompt.included contains only verbatim input queries', () => {
    const r = buildRawPrompt(CLEAN_ACTS, { includeSensitive: false });
    expect(r.included.length).toBeGreaterThan(0);
    for (const q of r.included) {
      expect(inputTexts.has(q), `fragment or mutated query in payload: "${q}"`).toBe(true);
    }
  });

  it('queryWeeks contains only verbatim input queries — commas must not split them', () => {
    const p = buildAnalysisPayload(CLEAN_ACTS, []);
    const flat = p.queryWeeks.flatMap(w => w.queries);
    expect(flat.length).toBeGreaterThan(0);
    for (const q of flat) {
      expect(inputTexts.has(q), `fragment or mutated query in queryWeeks: "${q}"`).toBe(true);
    }
  });

  it('a query containing a comma survives whole', () => {
    const p = buildAnalysisPayload(CLEAN_ACTS, []);
    const flat = p.queryWeeks.flatMap(w => w.queries);
    expect(p.recentQueries).toContain('best hotels in wailea, maui');
    expect(flat).toContain('best hotels in wailea, maui');
    expect(flat).not.toContain('best hotels in wailea');
    expect(flat).not.toContain('maui');
  });

  it('keystroke fragments are dropped: Google logs partially-typed queries as real searches', () => {
    const p = buildAnalysisPayload(CLEAN_ACTS, []);
    const all = [...p.recentQueries, ...p.queryWeeks.flatMap(w => w.queries)];
    expect(all).toContain('sea level rise projections');
    // 'sea leve' and 'palworld beach bas' are real acts in the fixture (as in
    // real Takeout data) — the payload must contain only the completed queries.
    expect(all).not.toContain('sea leve');
    expect(all).not.toContain('palworld beach bas');
  });
});

describe('golden guardrail (v5.0 §3): derived precise location never leaves the device', () => {
  // Precise home is INFERRED PII. deriveHome() computes it locally for Module
  // 1's coarse→precise reveal; it must never survive into a Tier-2/3 payload.
  const HOME_ACTS = [
    ...CLEAN_ACTS,
    search('bedford tx best breakfast tacos', 1),      // names the home suburb
    search('directions from bedford to dfw airport', 2), // suburb inside a query
    search('urgent care near 4821 maple street', 1),   // the home address, verbatim
  ];
  // The metro ("dfw"/"dallas") is deliberately absent — it is behavior-grade
  // and would gut every travel query. Only the precise tokens are excluded.
  const EXCLUDE = ['bedford', '4821 maple street'];

  it('drops whole queries that name the home suburb or address', () => {
    const p = buildAnalysisPayload(HOME_ACTS, [], [], [], false, undefined, EXCLUDE);
    const all = [...p.recentQueries, ...p.queryWeeks.flatMap(w => w.queries)];
    for (const q of all) {
      expect(/\bbedford\b/i.test(q), `home suburb leaked in payload: "${q}"`).toBe(false);
      expect(/4821 maple/i.test(q), `home address leaked in payload: "${q}"`).toBe(false);
    }
  });

  it('keeps the coarse metro — travel queries that mention it survive', () => {
    const p = buildAnalysisPayload(HOME_ACTS, [], [], [], false, undefined, EXCLUDE);
    const all = [...p.recentQueries, ...p.queryWeeks.flatMap(w => w.queries)];
    expect(all).toContain('flights dfw to maui october'); // "dfw" is not excluded
    expect(all).toContain('maui snorkeling spots');       // untouched signal survives
  });

  it('scrubs the excluded location from cross-source demographics and advertisers', () => {
    const p = buildAnalysisPayload(
      HOME_ACTS, [], [], [], false,
      {
        includeCrossSource: true,
        metaInferences: [{ label: 'Lives in Bedford' }, { label: 'Upper-middle income' }],
        advertisers: ['Bedford Dental Group', 'Delta'],
      },
      EXCLUDE
    );
    expect(p.metaProfile!.demographics).not.toContain('Lives in Bedford');
    expect(p.metaProfile!.demographics).toContain('Upper-middle income');
    expect(p.metaProfile!.topAdvertisers).not.toContain('Bedford Dental Group');
    expect(p.metaProfile!.topAdvertisers).toContain('Delta');
  });

  it('is a no-op when no exclusions are supplied (default arg)', () => {
    const withArg = buildAnalysisPayload(CLEAN_ACTS, [], [], [], false, undefined, []);
    const without = buildAnalysisPayload(CLEAN_ACTS, []);
    expect(withArg.recentQueries.sort()).toEqual(without.recentQueries.sort());
  });
});

describe('queryWeeks structure', () => {
  it('is non-empty when recent queries exist, and mirrors included', () => {
    const r = buildRawPrompt(CLEAN_ACTS, { includeSensitive: false });
    const p = buildAnalysisPayload(CLEAN_ACTS, []);
    expect(p.queryWeeks.length).toBeGreaterThan(0);
    const flat = p.queryWeeks.flatMap(w => w.queries).sort();
    expect(flat).toEqual([...r.included].sort());
  });

  it('every bucketed query appears in the rendered prompt text', () => {
    const r = buildRawPrompt(CLEAN_ACTS, { includeSensitive: false });
    for (const q of r.included) {
      expect(r.prompt, `included query missing from prompt: "${q}"`).toContain(q);
    }
  });
});
