import { describe, it, expect } from 'vitest';
import { deriveHome } from '../modules/exports/homeLocation';

describe('deriveHome — coarse→precise home derivation (v5.0 §3)', () => {
  it('prefers a concrete street address, at high confidence', () => {
    const h = deriveHome({
      addresses: ['urgent care near 4821 Maple Street bedford'],
      homePlaces: [['Bedford', 12]],
      metroLabel: 'Dallas',
    });
    expect(h).not.toBeNull();
    expect(h!.precision).toBe('address');
    expect(h!.confidence).toBe('high');
    expect(h!.precise.toLowerCase()).toContain('4821 maple street');
    // the address core AND the suburb region must both be scrubbable
    expect(h!.exclusions.some(e => e.includes('4821 maple street'))).toBe(true);
    expect(h!.metro).toBe('Dallas');
  });

  it('does NOT treat a researched travel-destination address as home (Wailea regression)', () => {
    // googlePii.address holds every address in the export, destinations included.
    // A resort address from trip research must not become "where you live".
    const h = deriveHome({
      addresses: ['directions to 3050 wailea alanui dr'], // the Andaz Maui resort
      homePlaces: [['Bedford', 18], ['Arlington', 6]],
      travelPlaces: ['Wailea', 'Maui', 'Honolulu'],
      metroLabel: 'Dallas',
    });
    // falls through the address tier (uncorroborated / names a travel place)
    // to the real home suburb
    expect(h!.precision).toBe('suburb');
    expect(h!.precise).toBe('Bedford');
    expect(h!.exclusions).not.toContain('wailea');
  });

  it('requires an address to name the home cluster before trusting it as home', () => {
    const h = deriveHome({
      addresses: ['200 Oak Lane'],             // bare street line, no locality
      homePlaces: [['Bedford', 10]],
      metroLabel: 'Dallas',
    });
    expect(h!.precision).toBe('suburb');       // uncorroborated address is skipped
    expect(h!.precise).toBe('Bedford');
  });

  it('falls back to the dominant home suburb when there is no address', () => {
    const h = deriveHome({
      addresses: [],
      homePlaces: [['Bedford', 18], ['Dallas', 4]],
      metroLabel: 'Dallas',
    });
    expect(h!.precision).toBe('suburb');
    expect(h!.precise).toBe('Bedford');
    expect(h!.confidence).toBe('medium');       // dominant + repeated
    expect(h!.exclusions).toContain('bedford'); // the token the payload guard matches
    expect(h!.exclusions).not.toContain('dallas'); // NEVER the metro
  });

  it('marks a thin or contested suburb as low confidence', () => {
    const h = deriveHome({
      homePlaces: [['Euless', 3], ['Bedford', 3]], // neither dominant, low volume
      metroLabel: 'Dallas',
    });
    expect(h!.precision).toBe('suburb');
    expect(h!.confidence).toBe('low');
  });

  it('does not treat the coarse metro itself as added precision', () => {
    const h = deriveHome({
      homePlaces: [['Dallas', 20]],  // same as the metro — no suburb-level gain
      metroLabel: 'Dallas',
    });
    expect(h).toBeNull();
  });

  it('ignores region/label junk as a suburb', () => {
    const h = deriveHome({
      homePlaces: [['Texas', 30], ['United States', 10]],
      metroLabel: 'Dallas',
    });
    expect(h).toBeNull();
  });

  it('returns null when there is nothing sharper than the metro', () => {
    expect(deriveHome({ addresses: [], homePlaces: [], metroLabel: 'Dallas' })).toBeNull();
  });

  it('never puts the metro in the exclusion list (it must stay in payloads)', () => {
    const h = deriveHome({
      addresses: ['home at 200 Oak Ln, bedford'],
      homePlaces: [['Bedford', 10]],
      metroLabel: 'Dallas',
    });
    expect(h!.exclusions.every(e => e !== 'dallas')).toBe(true);
  });
});
