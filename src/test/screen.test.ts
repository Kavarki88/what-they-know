import { describe, it, expect } from 'vitest';
import { screen } from '../modules/exports/phonePromptRaw';
import { expandAirports } from '../modules/exports/intent';
import {
  REDTEAM_PII,
  REDTEAM_SENSITIVE,
  REDTEAM_INCOHERENT,
  REDTEAM_SURVIVORS,
} from './fixtures';

const keep = (q: string) => screen(q, { includeSensitive: false });

describe('screen() — whole-query drop (v4.2 §1)', () => {
  it('keeps clean queries verbatim — never a substring', () => {
    for (const q of REDTEAM_SURVIVORS) {
      const d = keep(q);
      expect(d, q).toEqual({ keep: true, text: q });
    }
  });

  it('regression: "sea level" survives intact, never "sea leve"', () => {
    const d = keep('sea level rise projections');
    expect(d.keep).toBe(true);
    if (d.keep) expect(d.text).toBe('sea level rise projections');
  });

  it('drops PII queries whole', () => {
    for (const q of REDTEAM_PII) {
      const d = keep(q);
      expect(d.keep, q).toBe(false);
      if (!d.keep) expect(d.reason, q).toBe('pii');
    }
  });

  it('drops sensitive queries whole — health, non-human health, financial distress, political', () => {
    for (const q of REDTEAM_SENSITIVE) {
      const d = keep(q);
      expect(d.keep, q).toBe(false);
      if (!d.keep) expect(d.reason, q).toBe('sensitive');
    }
  });

  it('drops incoherent single tokens (coherence backstop, v4.2 §2)', () => {
    for (const q of REDTEAM_INCOHERENT) {
      const d = keep(q);
      expect(d.keep, q).toBe(false);
      if (!d.keep) expect(d.reason, q).toBe('incoherent');
    }
  });

  it('opting into sensitive keeps plain sensitive queries but NEVER named-person+context ones (v4.1 §2)', () => {
    const plain = screen('chest pain wont go away symptom', { includeSensitive: true });
    expect(plain.keep).toBe(true);

    for (const q of ['Natalie Harp affair', 'natalie harp affair']) {
      const d = screen(q, { includeSensitive: true });
      expect(d.keep, q).toBe(false);
    }
  });

  it('flags named persons: sensitive-context withheld, bare name amber', () => {
    const red = keep('natalie harp affair');
    expect(red.keep).toBe(false);
    if (!red.keep) expect(red.reason).toBe('sensitive');

    const amber = keep('hayden panettiere');
    expect(amber.keep).toBe(false);
    if (!amber.keep) expect(amber.reason).toBe('person');
  });

  it('flags org/employer queries', () => {
    for (const q of [
      'vance and huffman llc reviews',
      'meridian staffing llc careers',
      'acme corp employee benefits',
      'mexicodestinationclub member login',
      'workday login pto balance',
    ]) {
      const d = keep(q);
      expect(d.keep, q).toBe(false);
      if (!d.keep) expect(d.reason, q).toBe('org');
    }
  });

  it('does not mistake places or brands for people or orgs', () => {
    for (const q of [
      'best hotels in wailea, maui',
      'gulf shores rentals',
      'san francisco weekend trip',
      'road to hana maui stops',
      'Din Tai Fung reservations',   // capitalized pair inside a known brand
    ]) {
      expect(keep(q).keep, q).toBe(true);
    }
  });
});

describe('airport expansion needs flight context (over-normalization guard)', () => {
  it('does not expand "sea" outside flight context', () => {
    expect(expandAirports('sea level rise projections')).toBe('sea level rise projections');
  });

  it('expands codes only in flight context', () => {
    expect(expandAirports('flights sea to ogg')).toBe('flights seattle to maui');
  });
});
