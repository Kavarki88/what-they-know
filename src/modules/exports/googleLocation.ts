import JSZip from 'jszip';

export type Pt = { lat: number; lng: number };

export async function streamLocations(
  zip: JSZip,
  path: string,
  kind: 'location-legacy' | 'location-timeline-v2',
  onPoint: (p: Pt) => void
): Promise<void> {
  const file = zip.file(path);
  if (!file) return;

  const RE = kind === 'location-legacy'
    ? /"latitudeE7":\s*(-?\d+)\s*,\s*"longitudeE7":\s*(-?\d+)/g
    : /(-?\d{1,3}\.\d{4,})°?\s*,\s*(-?\d{1,3}\.\d{4,})°?/g;

  let tail = '';
  await new Promise<void>((resolve, reject) => {
    (file as any).internalStream('string')
      .on('data', (chunk: string) => {

        const buf = tail + chunk;
        RE.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = RE.exec(buf))) {
          const lat = kind === 'location-legacy' ? +m[1] / 1e7 : +m[1];
          const lng = kind === 'location-legacy' ? +m[2] / 1e7 : +m[2];
          if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
            onPoint({ lat, lng });
          }
        }
        tail = buf.slice(-200);
      })
      .on('error', reject)
      .on('end', () => resolve());
  });
}
