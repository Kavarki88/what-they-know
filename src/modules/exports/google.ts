import { clean } from '../../core/splitLabels';
import JSZip from 'jszip';
import { streamLocations, Pt } from './googleLocation';
import { DiscoveryEntry } from '../../core/discover';
import { parseMyActivity, Act } from './myActivity';
import { runInference } from './inference';
import { googlePersona } from './googlePersona';
import { scanPII } from './pii';
import { mapsPlaces, MapsPlacesResult } from './mapsPlaces';
import { detectTermIntents, clusterIntents, TermIntent } from './intent';
import { clusterTrips } from './trips';
import { youtubeInsights, YouTubeInsightsResult } from './youtube';

function stripGoogleTimestamp(str: string): string {
  if (!str) return '';
  return str
    .replace(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2},\s+\d{4}.*$/i, '')
    .replace(/\b\d{4}-\d{2}-\d{2}.*$/, '')
    .trim();
}

const GEOCODE_REGEX = /-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/;

export async function parseGoogle(
  paths: string[],
  read: (p: string) => Promise<string>,
  zip?: JSZip,
  discovery?: DiscoveryEntry[],
  onProgress?: (label: string) => void
) {
  const find = (re: RegExp) => paths.find(p => re.test(p));
  const progress = (label: string) => { if (onProgress) onProgress(label); };

  // 1. LOCATION STATE UX & STREAMING PARSER
  let totalLocationPoints = 0;
  const samplePoints: Pt[] = [];

  const locEntry = discovery?.find(d => d.kind === 'location-legacy' || d.kind === 'location-timeline-v2');
  const locPath = locEntry ? locEntry.path : find(/records\.json$/i);
  const hasCoords = !!locPath;
  const onDeviceOnly = !hasCoords && (discovery?.some(r => /timeline\/(settings|encrypted backups)/i.test(r.path)) ?? paths.some(p => /timeline\/(settings|encrypted backups)/i.test(p)));

  const locationState: 'ready' | 'on-device' | 'absent' =
    hasCoords ? 'ready' : onDeviceOnly ? 'on-device' : 'absent';

  if (zip && locPath) {
    progress('Streaming location history…');
    const kind = locEntry ? (locEntry.kind as 'location-legacy' | 'location-timeline-v2') : 'location-legacy';
    await streamLocations(zip, locPath, kind, (pt) => {
      totalLocationPoints++;
      if (totalLocationPoints % 50 === 0) {
        samplePoints.push(pt);
      }
    });
  }

  // 2. MULTI-FOLDER MYACTIVITY INGEST & INFERENCE ENGINE
  const allActs: Act[] = [];
  const folderCounts: Record<string, number> = {};

  const searchQueriesSet = new Set<string>();
  const adsSeenSet = new Set<string>();
  let adInteractionsCount = 0;

  const activityPaths = paths.filter(p => /\.(json|html?)$/i.test(p) && p.toLowerCase().includes('myactivity'));
  let activityIdx = 0;

  for (const path of activityPaths) {
    const folderMatch = path.match(/My Activity\/([^/]+)\//i);
    const folderName = folderMatch ? folderMatch[1] : 'Other';

    activityIdx++;
    progress(`Parsing ${folderName} activity (${activityIdx}/${activityPaths.length})…`);
    const content = await read(path);

    if (/\.json$/i.test(path)) {
      try {
        const records = JSON.parse(content);
        const acts = parseMyActivity(folderName, Array.isArray(records) ? records : []);
        for (const a of acts) {
          allActs.push(a);
          // JSON-format exports must feed the same derived sets as HTML —
          // without this, JSON users get an empty Search History Vault.
          if (/Searched for/i.test(a.verb) && a.text.length > 2 && a.text.length < 90 && !a.text.includes('http') && !GEOCODE_REGEX.test(a.text)) {
            searchQueriesSet.add(a.text);
          }
        }
        folderCounts[folderName] = (folderCounts[folderName] || 0) + acts.length;
      } catch {}
    } else if (/\.html?$/i.test(path)) {
      const matches = [...content.matchAll(/<div[^>]*class="[^"]*content-cell[^"]*"[^>]*>(.*?)<\/div>/gi)];
      folderCounts[folderName] = (folderCounts[folderName] || 0) + matches.length;

      for (const m of matches) {
        const block = m[1];
        const text = clean(stripGoogleTimestamp(block));
        if (!text || text.length > 150) continue;

        const dateMatch = block.match(/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2},\s+\d{4},\s+\d{1,2}:\d{2}:\d{2}\s+(?:AM|PM)/i);
        const time = dateMatch ? dateMatch[0] : undefined;
        const ts = time ? Date.parse(time) : undefined;

        // Maps place/direction cells carry the place name in a link's anchor
        // text (often with NO verb prefix — just "San Francisco") and its
        // @lat,lng in the href. Capture these first so mapsPlaces can locate
        // home by density and classify travel by distance. Verb stays 'Viewed'
        // so nothing leaks into the seeking-verb intent pipeline.
        if (folderName === 'Maps') {
          const placeLink = block.match(/href=["'](https:\/\/www\.google\.com\/maps\/place\/[^"']+)["']/i);
          const dirLink = block.match(/href=["'](https:\/\/www\.google\.com\/maps\/dir\/[^"']+)["']/i);
          if (placeLink) {
            const anchor = block.match(/>([^<]{1,60})<\/a>/);
            const name = anchor ? clean(anchor[1]) : '';
            if (name) allActs.push({ source: 'Maps', verb: 'Viewed', text: name, url: placeLink[1], time, ts });
            continue;
          }
          if (dirLink) {
            // Destination name is messy (business + street address); keep only
            // the coordinate for the home-density fix, not the label.
            allActs.push({ source: 'Maps', verb: 'Viewed', text: '', url: dirLink[1], time, ts });
            continue;
          }
        }

        if (/Viewed ad|Clicked ad|Ad shown|Visited ad/i.test(text)) {
          adInteractionsCount++;
          const linkMatch = block.match(/href=["'](https?:\/\/[^"']+)["']/i);
          if (linkMatch) {
            const hostMatch = linkMatch[1].match(/^https?:\/\/([^/]+)/);
            if (hostMatch && hostMatch[1]) {
              const host = hostMatch[1].replace(/^www\./, '');
              if (!/google\.|doubleclick\./i.test(host)) adsSeenSet.add(host);
            }
          }
        } else if (/Searched for\s+(.*)/i.test(text)) {
          const queryMatch = text.match(/Searched for\s+(.*)/i);
          if (queryMatch) {
            const q = clean(stripGoogleTimestamp(queryMatch[1]));
            if (q.length > 2 && q.length < 90 && !q.includes('http') && !GEOCODE_REGEX.test(q)) {
              searchQueriesSet.add(q);
              allActs.push({ source: 'Search', verb: 'Searched for', text: q, time, ts });
            }
          }
        } else if (/Viewed\s+(.*)|Directions to\s+(.*)/i.test(text)) {
          // Capture the Maps href — it carries the @lat,lng of the place, which
          // mapsPlaces uses to locate home by density and classify travel by
          // distance (no hard-coded metro). Verb stays 'Viewed' so this doesn't
          // leak into the seeking-verb intent pipeline; mapsPlaces reads the
          // "Directions to" cue from the text itself.
          const linkMatch = block.match(/href=["'](https?:\/\/[^"']+)["']/i);
          allActs.push({ source: folderName, verb: 'Viewed', text, url: linkMatch?.[1], time, ts });
        } else if (/Watched\s+(.*)/i.test(text)) {
          const chMatch = block.match(/href=["']https?:\/\/www\.youtube\.com\/channel\/[^"']+["'][^>]*>(.*?)<\/a>/i);
          const channel = chMatch ? clean(chMatch[1]) : undefined;
          allActs.push({ source: 'YouTube', verb: 'Watched', text, channel, time, ts });
        }
      }
    }
  }

  // SORT NEWEST FIRST
  allActs.sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0));

  // 3. RUN INFERENCE ENGINE, TRIP-CLUSTERED ENTITY INTENTS, YOUTUBE INSIGHTS, PII SCANNER & MAPS PLACES
  progress('Running inference & clustering…');
  const inferences = runInference(allActs);
  const termIntents: TermIntent[] = clusterTrips(clusterIntents(detectTermIntents(allActs)));
  const ytInsights: YouTubeInsightsResult = youtubeInsights(allActs);
  const corpus = Object.entries(folderCounts).map(([source, count]) => ({ source, count }));
  const persona = googlePersona(inferences, corpus);
  const piiData = scanPII(allActs);
  const topMapsPlaces: MapsPlacesResult = mapsPlaces(allActs);

  return {
    source: 'google' as const,
    locationState,
    locations: samplePoints.map(p => ({ lat: p.lat, lng: p.lng, ts: '' })),
    totalLocationPoints,
    dateRangeSpan: 'Recorded History',
    searchQueries: Array.from(searchQueriesSet),
    adsSeen: Array.from(adsSeenSet),
    adInteractionsCount,
    inferences,
    termIntents,
    ytInsights,
    persona,
    piiData,
    topMapsPlaces,
    folderCounts,
    acts: allActs
  };
}
