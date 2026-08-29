import { describe, it, expect } from 'vitest';
import { mapsPlaces, extractCoord, localityOf } from '../modules/exports/mapsPlaces';
import type { Act } from '../modules/exports/myActivity';

const NOW = Date.parse('2026-08-20T12:00:00Z');
const DAY = 86_400_000;

// A Maps place cell: the anchor text (a POI label or "City, Region") plus an
// @lat,lng href, exactly as the real export encodes it.
function view(name: string, lat: number, lng: number, daysAgo: number): Act {
  return {
    source: 'Maps',
    verb: 'Viewed',
    text: name,
    url: `https://www.google.com/maps/place/${encodeURIComponent(name)}/@${lat},${lng},12z/data=!3m1!4b1`,
    ts: NOW - daysAgo * DAY,
  };
}

const DFW = {
  dallas:    [32.7767, -96.7970],
  arlington: [32.7357, -97.1081],
  grapevine: [32.9343, -97.0781],
  bedford:   [32.8440, -97.1431],
} as const;
const MONTREAL = [45.5019, -73.5674] as const;
const MAUI = [20.7943, -156.3319] as const;
const LONDON = { westminster: [51.4975, -0.1357], camden: [51.5390, -0.1426], soho: [51.5137, -0.1341] } as const;
const PARIS = [48.8566, 2.3522] as const;

describe('mapsPlaces — geographic home/travel split (no hard-coded metro)', () => {
  it('classifies home vs travel by distance from the density centre', () => {
    const acts: Act[] = [
      view('Dallas, TX', ...DFW.dallas, 1),
      view('Arlington, TX', ...DFW.arlington, 6),
      view('Grapevine, TX', ...DFW.grapevine, 13),
      view('Bedford, TX', ...DFW.bedford, 22),
      view('Dallas, TX', ...DFW.dallas, 31),
      view('Arlington, TX', ...DFW.arlington, 44),
      view('Grapevine, TX', ...DFW.grapevine, 58),
      view('Bedford, TX', ...DFW.bedford, 70),
      view('Montreal, QC', ...MONTREAL, 3),
      view('Montreal, QC', ...MONTREAL, 4),
    ];
    const r = mapsPlaces(acts);
    expect(r.travel.map(([p]) => p)).toContain('Montreal, QC');
    expect(r.home.map(([p]) => p).sort()).toEqual(['Arlington, TX', 'Bedford, TX', 'Dallas, TX', 'Grapevine, TX']);
    expect(r.home.map(([p]) => p)).not.toContain('Montreal, QC');
  });

  it('a heavily-researched trip does NOT become home (distinct-days beats raw volume)', () => {
    const acts: Act[] = [
      // Home: 6 lookups on 6 different days (routine)
      view('Dallas, TX', ...DFW.dallas, 2),
      view('Arlington, TX', ...DFW.arlington, 9),
      view('Dallas, TX', ...DFW.dallas, 17),
      view('Bedford, TX', ...DFW.bedford, 25),
      view('Grapevine, TX', ...DFW.grapevine, 40),
      view('Dallas, TX', ...DFW.dallas, 55),
      // Maui: 20 lookups confined to a 3-day planning burst
      ...Array.from({ length: 20 }, (_, i) => view('Wailea, HI', ...MAUI, 5 + (i % 3))),
    ];
    const r = mapsPlaces(acts);
    expect(r.home.map(([p]) => p)).toContain('Dallas, TX');
    expect(r.home.map(([p]) => p)).not.toContain('Wailea, HI');
    expect(r.travel.map(([p]) => p)).toContain('Wailea, HI');
  });

  it('generalizes to any city — a London home puts Paris in travel', () => {
    const acts: Act[] = [
      view('Westminster, London', ...LONDON.westminster, 1),
      view('Camden, London', ...LONDON.camden, 8),
      view('Soho, London', ...LONDON.soho, 15),
      view('Westminster, London', ...LONDON.westminster, 23),
      view('Camden, London', ...LONDON.camden, 34),
      view('Soho, London', ...LONDON.soho, 46),
      view('Westminster, London', ...LONDON.westminster, 60),
      view('Camden, London', ...LONDON.camden, 72),
      view('Paris, France', ...PARIS, 5),
      view('Paris, France', ...PARIS, 6),
    ];
    const r = mapsPlaces(acts);
    expect(r.travel.map(([p]) => p)).toContain('Paris, France');
    expect(r.home.map(([p]) => p)).toContain('Westminster, London');
    expect(r.home.map(([p]) => p)).not.toContain('Paris, France');
  });

  it('normalizes POI labels to a City, Region locality and dedups across them', () => {
    const acts: Act[] = [
      view('Real Thai Cuisine, 2230 S Collins St, Arlington, TX 76010', ...DFW.arlington, 2),
      view('Micro Center, 13929 N Central Expy, Dallas, TX 75243', ...DFW.dallas, 9),
      view('CVS, 6749 Main St, The Colony, TX 75056', 33.09, -96.89, 18),
      view('Sushi Soho, 1925 Airport Fwy, Bedford, TX 76021', ...DFW.bedford, 27),
      view('Dallas, TX', ...DFW.dallas, 40),                 // bare city dedups with the POI above
      view('Cartel Taco Bar, 506 E Division St, Arlington, TX 76011', ...DFW.arlington, 48),
      view('Mexican Sugar, 3215 Regent Blvd, Irving, TX 75063', 32.90, -97.04, 55),
      view('Grapevine Mills, 3000 Grapevine Mills Pkwy, Grapevine, TX 76051', ...DFW.grapevine, 63),
      view('Hyatt Regency Seattle, 808 Howell St, Seattle, WA 98101', 47.6131, -122.3325, 6),
    ];
    const r = mapsPlaces(acts);
    const home = r.home.map(([p]) => p);
    expect(home).toContain('Dallas, TX');
    expect(home).toContain('Arlington, TX');
    expect(home).toContain('The Colony, TX');
    // the two Dallas rows (POI + bare) collapse to one locality
    expect(home.filter(p => p === 'Dallas, TX').length).toBe(1);
    expect(r.travel.map(([p]) => p)).toContain('Seattle, WA');
  });

  it('drops chain/POI names with no resolvable locality (no address)', () => {
    const acts: Act[] = [
      ...Array.from({ length: 8 }, (_, i) => view('Dallas, TX', ...DFW.dallas, i * 4 + 1)),
      { source: 'Maps', verb: 'Viewed', text: 'Starbucks', url: `https://www.google.com/maps/place/Starbucks/@32.9,-96.9,15z`, ts: NOW - DAY },
      { source: 'Maps', verb: 'Viewed', text: 'Tesla Supercharger', url: `https://www.google.com/maps/place/Tesla/@33.0,-97.0,15z`, ts: NOW - 2 * DAY },
      view('Nashville, TN', 36.1627, -86.7816, 3),
    ];
    const r = mapsPlaces(acts);
    const names = [...r.home, ...r.travel].map(([p]) => p.toLowerCase());
    expect(names).not.toContain('starbucks');
    expect(names.join('|')).not.toContain('supercharger');
    expect(r.travel.map(([p]) => p)).toContain('Nashville, TN');
  });

  it('falls back to a best-effort frequency list when coordinates are absent', () => {
    const noCoord = (name: string): Act => ({ source: 'Maps', verb: 'Viewed', text: name, ts: NOW });
    const r = mapsPlaces([noCoord('Reykjavik, IS'), noCoord('Reykjavik, IS'), noCoord('Oslo, NO')]);
    expect(r.home).toEqual([]);
    expect(r.travel.map(([p]) => p)).toEqual(['Reykjavik, IS', 'Oslo, NO']);
  });
});

describe('localityOf — POI label → City, Region', () => {
  it('keeps the last two address segments, dropping business + street + postcode', () => {
    expect(localityOf('Hyatt Regency Seattle, 808 Howell St, Seattle, WA 98101')).toBe('Seattle, WA');
    expect(localityOf('Real Thai Cuisine, 2230 S Collins St, Arlington, TX 76010')).toBe('Arlington, TX');
    expect(localityOf('Camden, London')).toBe('Camden, London');
    expect(localityOf('New Orleans, LA')).toBe('New Orleans, LA');
  });

  it('returns null for a bare name with no locality', () => {
    expect(localityOf('Starbucks')).toBeNull();
    expect(localityOf('Tesla Supercharger')).toBeNull();
  });
});

describe('extractCoord — coordinate parsing from Maps hrefs', () => {
  it('reads @lat,lng from a place link', () => {
    expect(extractCoord('https://www.google.com/maps/place/Seattle/@47.6062,-122.3321,12z')).toEqual({ lat: 47.6062, lng: -122.3321 });
  });

  it('uses the destination pin (not the route midpoint) for directions links', () => {
    const url = 'https://www.google.com/maps/dir/Dallas/Austin/@31.5,-97.5,7z/data=!4m2!3d30.2672!4d-97.7431';
    expect(extractCoord(url)).toEqual({ lat: 30.2672, lng: -97.7431 });
  });

  it('reads the center= parameter form', () => {
    expect(extractCoord('https://www.google.com/maps/@?api=1&map_action=map&center=32.7999,-97.0821&zoom=12')).toEqual({ lat: 32.7999, lng: -97.0821 });
  });

  it('returns null when there is no coordinate', () => {
    expect(extractCoord('https://maps.google.com/?cid=12345')).toBeNull();
    expect(extractCoord(undefined)).toBeNull();
  });
});
