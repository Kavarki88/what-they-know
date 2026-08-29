import { clean } from '../../core/splitLabels';

export interface Act {
  source: string;
  verb: string;
  text: string;
  url?: string;
  channel?: string;
  time?: string;
  ts?: number;
  product?: string;
}

const VERB = /^(Searched for|Watched|Viewed|Visited|Used|Read|Listened to|Directions to|Installed|Looked up|Booked)\s+/i;

export function parseMyActivity(source: string, records: any[]): Act[] {
  const out: Act[] = [];
  if (!Array.isArray(records)) return out;

  for (const r of records) {
    const title = clean(r.title ?? '');
    if (!title) continue;
    const vm = title.match(VERB);
    const time = r.time ?? r.timestamp;
    const product = Array.isArray(r.products) ? r.products[0] : (typeof r.product === 'string' ? r.product : undefined);

    out.push({
      source,
      verb: vm ? vm[1] : '',
      text: vm ? title.slice(vm[0].length) : title,
      url: r.titleUrl,
      channel: r.subtitles?.[0]?.name ? clean(r.subtitles[0].name) : undefined,
      time,
      ts: time ? Date.parse(time) : undefined,
      product,
    });
  }
  return out;
}

export const INGEST_FOLDERS = /My Activity\/(Search|Maps|YouTube|YouTube Music|Chrome|Google News|Google Play Store|Image Search|Flights|Hotels|Shopping|Assistant)\//i;
