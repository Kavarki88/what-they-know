import { describe, it, expect } from 'vitest';
import { detectTermIntents, clusterIntents, terms } from '../modules/exports/intent';
import { CLEAN_ACTS } from './fixtures';

// Tier-1 heuristic clustering is an accepted-imperfect fallback (the model
// replaces it in Tier 3). These tests hold only the golden assertion line:
// a card may be imperfect, but its title must not lie about its evidence.

describe('golden assertion: card title appears in its own evidence (v3.8)', () => {
  const clusters = clusterIntents(detectTermIntents(CLEAN_ACTS));

  it('produces clusters from the fixture', () => {
    expect(clusters.length).toBeGreaterThan(0);
  });

  it('every card title appears in >=20% of its own evidence queries', () => {
    // Membership is checked in the terms() vocabulary the title came from —
    // same normalization (stopwords, airport expansion) as the clusterer.
    for (const c of clusters) {
      expect(c.evidence.length, `cluster "${c.term}" has no evidence`).toBeGreaterThan(0);
      const matches = c.evidence.filter(e => terms(e.text).includes(c.term.toLowerCase()));
      const ratio = matches.length / c.evidence.length;
      expect(ratio, `"${c.term}" appears in only ${(ratio * 100).toFixed(0)}% of its evidence`).toBeGreaterThanOrEqual(0.2);
    }
  });

  it('distinct topics stay distinct — no "Maui = Palworld" mislabel', () => {
    const maui = clusters.find(c => c.term.includes('maui'));
    const palworld = clusters.find(c => c.term.includes('palworld'));
    expect(maui, 'expected a maui cluster').toBeTruthy();
    expect(palworld, 'expected a palworld cluster').toBeTruthy();

    for (const e of maui!.evidence) {
      expect(e.text.toLowerCase()).not.toContain('palworld');
    }
    for (const e of palworld!.evidence) {
      expect(e.text.toLowerCase()).not.toContain('maui');
    }
  });
});
