import type { Act } from './myActivity';

// Home vs. travel, derived geographically from the export itself — no metro is
// hard-coded, so it generalizes to any city on Earth. Every Maps activity cell
// carries an @lat,lng in its href; we cluster those coordinates, locate HOME as
// the densest cluster *by distinct days* (routine, spread across the whole
// history — not a single trip's burst of lookups), then label each named place
// HOME or TRAVEL by its distance from that centre.

export interface MapsPlacesResult {
  travel: [string, number][];
  home: [string, number][];
}

// Non-places: UI chrome, verbs left bare after stripping, whole countries.
const JUNK_PLACE = /^(in google maps|google maps|used maps|for you|area|your timeline\b.*|timeline viewed|viewed|maps|united states|southern united states|north america|europe|asia|africa|oceania|south america)$/i;
// Bare administrative regions/countries aren't specific enough to show.
const BARE_REGION = /^(texas|california|florida|new york|washington|oregon|nevada|arizona|colorado|illinois|georgia|ontario|quebec|british columbia|alberta|england|scotland|wales|united kingdom|canada|mexico|france|germany|spain|italy|japan|australia|india|china|brazil|[a-z\s]+ province)$/i;

type Coord = { lat: number; lng: number };

const HOME_RADIUS_KM = 75;  // a metro's far suburbs still count as home
const CELL_DEG = 0.25;      // ~25 km density grid
const DAY = 86_400_000;

// Pull the place's coordinate out of a Maps href.
export function extractCoord(url?: string): Coord | null {
  if (!url) return null;
  // For a directions link the "@" is the route MIDPOINT (misleading); the real
  // destination is the last pin, encoded as !3d<lat>!4d<lng>.
  if (/\/maps\/dir\//i.test(url)) {
    const pins = [...url.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)];
    if (pins.length) {
      const p = pins[pins.length - 1];
      return { lat: +p[1], lng: +p[2] };
    }
    return null;
  }
  const at = url.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (at) return { lat: +at[1], lng: +at[2] };
  const pin = url.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (pin) return { lat: +pin[1], lng: +pin[2] };
  // "general area" / saved-place links use a center= parameter.
  const center = url.match(/[?&]center=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (center) return { lat: +center[1], lng: +center[2] };
  return null;
}

// Great-circle-ish distance, good to a few % at metro scale.
function km(a: Coord, b: Coord): number {
  const dLat = (a.lat - b.lat) * 111;
  const dLng = (a.lng - b.lng) * 111 * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.hypot(dLat, dLng);
}

function cleanPlaceName(text: string): string {
  return text
    .replace(/^(Viewed|Explored|Searched for|Directions to|Used)\s+/i, '')
    .replace(/^(the\s+)?area\s+(around|in|near)\s+/i, '')
    .trim();
}

const STREET_WORD = /\b(st|street|ave|avenue|rd|road|dr|drive|blvd|boulevard|ln|lane|way|ct|court|cir|circle|hwy|expy|fwy|pkwy|parkway|ste|suite|unit|apt|fl|floor)\b/i;

// Reduce a Maps POI label to its "City, Region" locality so the lists read as
// places, dedup across every business in the same city, and shed chain noise
// (a bare "Starbucks" or "Tesla Supercharger" has no locality → dropped). This
// is region-agnostic: it keeps the last two address-like segments after
// dropping the street line and postal code, so "…, Seattle, WA 98101" and
// "Camden, London" both collapse correctly — no US-only assumptions.
export function localityOf(name: string): string | null {
  const parts = name.split(',').map(s => s.trim()).filter(Boolean);
  if (parts.length < 2) return null; // need an address/region to trust a locality
  const alpha = parts
    // strip trailing postcode tokens (US ZIP, UK/CA alphanumeric) — any trailing
    // whitespace-delimited token containing a digit
    .map(p => p.replace(/(\s+\S*\d\S*)+$/, '').trim())
    // a real city/region has no digits and isn't a street line
    .filter(p => p && !/\d/.test(p) && !STREET_WORD.test(p));
  if (!alpha.length) return null;
  return alpha.slice(-2).join(', ');
}

function isJunkName(name: string): boolean {
  const low = name.toLowerCase();
  if (JUNK_PLACE.test(low) || BARE_REGION.test(low)) return true;
  if (/-?\d{1,3}\.\d{3,}\s*,/.test(name)) return true;  // a raw coordinate label
  if (/^\d{1,6}\s/.test(name)) return true;             // starts with a street number → an address, not a place
  return name.length < 2 || name.length > 60;
}

export function mapsPlaces(acts: Act[]): MapsPlacesResult {
  const coords: { c: Coord; day: number | null }[] = [];
  // name -> lookups, keeping each lookup's coordinate for later placement
  const places = new Map<string, { count: number; coords: Coord[] }>();

  for (const a of acts) {
    if (a.source !== 'Maps') continue;
    const coord = extractCoord(a.url);
    if (coord) coords.push({ c: coord, day: a.ts ? Math.floor(a.ts / DAY) : null });

    // Coordinates above feed the home centroid for EVERY act (chains and
    // bare pins included); the named lists below keep only resolvable
    // localities so the display stays clean.
    const locality = localityOf(cleanPlaceName(a.text));
    if (!locality || isJunkName(locality)) continue;
    const rec = places.get(locality) ?? { count: 0, coords: [] };
    rec.count++;
    if (coord) rec.coords.push(coord);
    places.set(locality, rec);
  }

  const rank = (m: [string, number][]) => m.sort((a, b) => b[1] - a[1]);

  // Too few coordinates to localize home (e.g. a JSON export without hrefs):
  // fall back to a best-effort frequency list with no home split.
  if (coords.length < 8) {
    const all = rank([...places].map(([n, r]) => [n, r.count] as [string, number]));
    return { travel: all.slice(0, 20), home: [] };
  }

  // HOME = the grid cell looked up on the most DISTINCT DAYS. Distinct-days,
  // not raw hits, is what separates where you live (routine, spread across the
  // whole history) from a single heavily-researched trip (a burst confined to a
  // few days) — otherwise a 150-lookup vacation could outvote home.
  type Cell = { days: Set<number>; n: number; sumLat: number; sumLng: number };
  const cells = new Map<string, Cell>();
  for (const { c, day } of coords) {
    const key = `${Math.round(c.lat / CELL_DEG)},${Math.round(c.lng / CELL_DEG)}`;
    const cell = cells.get(key) ?? { days: new Set(), n: 0, sumLat: 0, sumLng: 0 };
    if (day !== null) cell.days.add(day);
    cell.n++; cell.sumLat += c.lat; cell.sumLng += c.lng;
    cells.set(key, cell);
  }
  const weight = (cell: Cell) => (cell.days.size > 0 ? cell.days.size : cell.n);
  let densest: Cell | null = null;
  for (const cell of cells.values()) {
    if (!densest || weight(cell) > weight(densest)) densest = cell;
  }
  const seed: Coord = { lat: densest!.sumLat / densest!.n, lng: densest!.sumLng / densest!.n };
  // Refine the centre to the mean of every coordinate within metro range of the
  // densest cell, so a sprawling metro's centroid isn't pinned to one suburb.
  let sLat = 0, sLng = 0, sN = 0;
  for (const { c } of coords) if (km(c, seed) <= HOME_RADIUS_KM) { sLat += c.lat; sLng += c.lng; sN++; }
  const homeCentre: Coord = sN ? { lat: sLat / sN, lng: sLng / sN } : seed;

  const home: [string, number][] = [];
  const travel: [string, number][] = [];
  for (const [name, rec] of places) {
    if (!rec.coords.length) continue; // no coordinate → can't place it; skip
    const mean: Coord = {
      lat: rec.coords.reduce((s, c) => s + c.lat, 0) / rec.coords.length,
      lng: rec.coords.reduce((s, c) => s + c.lng, 0) / rec.coords.length,
    };
    (km(mean, homeCentre) <= HOME_RADIUS_KM ? home : travel).push([name, rec.count]);
  }

  return { travel: rank(travel).slice(0, 20), home: rank(home).slice(0, 10) };
}
