import JSZip from 'jszip';

export interface DiscoveryEntry {
  path: string;
  kind: 'location-legacy' | 'location-timeline-v2' | 'myactivity' | 'unknown';
  keys: string;
  sample?: unknown;
}

export async function discoverArchive(zip: JSZip): Promise<DiscoveryEntry[]> {
  const report: DiscoveryEntry[] = [];
  for (const path of Object.keys(zip.files)) {
    const f = zip.files[path];
    if (f.dir) continue;

    if (/\.json$/i.test(path)) {
      const head = (await f.async('string')).slice(0, 20000); // peek only — safe on huge files
      let kind: DiscoveryEntry['kind'] = 'unknown';

      if (/latitudeE7/.test(head)) {
        kind = 'location-legacy';
      } else if (/semanticSegments|timelinePath|"point":/.test(head)) {
        kind = 'location-timeline-v2';
      } else if (/"header":/.test(head)) {
        kind = 'myactivity';
      }

      let keys = '';
      try {
        const parsed = JSON.parse(head);
        keys = Array.isArray(parsed) ? `[array ${parsed.length}]` : Object.keys(parsed).join(',');
      } catch {
        keys = [...head.matchAll(/"(\w+)":/g)].map(m => m[1]).slice(0, 20).join(',');
      }

      report.push({ path, kind, keys });
    }
  }

  return report;
}
