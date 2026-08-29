import { describe, it, expect } from 'vitest';
import { clusterTrips } from '../modules/exports/trips';
import type { TermIntent } from '../modules/exports/intent';

function ent(
  term: string,
  ids: number[],
  evidence: string[],
  memberTerms: string[] = []
): TermIntent {
  return {
    term,
    kind: null,
    recentCount: ids.length,
    recentDays: 5,
    priorCount: 0,
    novel: true,
    lift: 5,
    score: ids.length * 5,
    queryIds: new Set(ids),
    memberTerms,
    evidence: evidence.map(text => ({ source: 'Search', text })),
  };
}

describe('clusterTrips — the Maui=Palworld merge class', () => {
  it('does not union clusters over a thin bridge of shared query ids', () => {
    const maui = ent(
      'maui',
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      ['flights dfw to ogg', 'maui resorts wailea', 'road to hana maui', 'maui weather october', 'best beaches maui']
    );
    // Palworld cluster that dragged in two maui-ish ids via a generic
    // "beach" term (ids 1, 2 overlap).
    const palworld = ent(
      'palworld',
      [1, 2, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30],
      ['palworld beach base ideas', 'palworld dedicated server', 'palworld breeding combos'],
      ['beach base']
    );

    const out = clusterTrips([maui, palworld]);

    const trip = out.find(c => c.isTrip);
    expect(trip, 'expected a maui trip').toBeTruthy();
    expect(trip!.term).toBe('maui');
    // Palworld must not be inside the trip.
    expect(trip!.memberTerms ?? []).not.toContain('palworld');
    expect(trip!.recentCount).toBeLessThanOrEqual(12);

    // Palworld survives as its own non-trip cluster (generic "beach base"
    // does not make it travel).
    const pal = out.find(c => c.term === 'palworld');
    expect(pal).toBeTruthy();
    expect(pal!.isTrip).toBeFalsy();
    expect(pal!.kind).not.toBe('planning a trip');
  });

  it('a BARE "beach" member term does not confer travel-ness (real-data regression)', () => {
    // Clustering tokenizes "palworld beach base" down to a bare "beach" member
    // (not the "beach base" phrase isGeneric catches). Without the generic
    // travel-word guard this dragged the whole gaming cluster into the Maui
    // trip (rc 34 → 215, Palworld erased) on the real export.
    const maui = ent('maui', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      ['flights dfw to ogg', 'maui resorts wailea', 'road to hana maui', 'best beaches maui']);
    const palworld = ent('palworld', [20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33],
      ['palworld beach base ideas', 'palworld dedicated server', 'palworld breeding combos'],
      ['beach', 'pals', 'farm', 'dedicated server']); // bare "beach", as real clustering produces

    const out = clusterTrips([maui, palworld]);
    const pal = out.find(c => c.term === 'palworld');
    expect(pal, 'Palworld must survive as its own cluster').toBeTruthy();
    expect(pal!.isTrip).toBeFalsy();
    const trip = out.find(c => c.isTrip && c.term === 'maui');
    expect(trip!.recentCount).toBeLessThanOrEqual(12); // not inflated by Palworld's ids
  });

  it('still unions genuinely co-occurring travel clusters', () => {
    const flights = ent('maui flights', [1, 2, 3, 4, 5, 6, 7, 8], [
      'flights dfw to ogg', 'maui flights october', 'nonstop flights maui',
    ]);
    const hotels = ent('wailea', [4, 5, 6, 7, 8, 40, 41], [
      'maui resorts wailea', 'wailea hotel deals', 'andaz maui wailea',
    ]);

    const out = clusterTrips([flights, hotels]);
    const trips = out.filter(c => c.isTrip);
    expect(trips).toHaveLength(1);
    expect(trips[0].term).toBe('maui');
    expect(trips[0].recentCount).toBe(10);
  });

  it('a merged component whose destination is absent from its evidence is rejected as a trip', () => {
    // Travel-looking cluster whose evidence never names any destination:
    // the destName gate must refuse to present it as a trip.
    const vague = ent('resort', [1, 2, 3, 4, 5], [
      'palworld beach base ideas', 'palworld oil rig loot', 'palworld breeding combos',
    ]);
    const out = clusterTrips([vague]);
    expect(out.filter(c => c.isTrip)).toHaveLength(0);
    expect(out.find(c => c.term === 'resort')).toBeTruthy();
  });
});
