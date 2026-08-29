import type { Act } from './myActivity';

const DAY = 86_400_000;
const MUSIC_CHANNEL = /-\s*Topic$|VEVO$/i;

export function isMusic(a: Act): boolean {
  return a.product === 'YouTube Music'
      || a.source === 'YouTube Music'
      || (!!a.channel && MUSIC_CHANNEL.test(a.channel));
}

const cleanArtist = (c: string) => c.replace(/\s*-\s*Topic$/i, '').replace(/\s*VEVO$/i, '').trim();

export interface YouTubeInsightsResult {
  totalWatched: number;
  recentWatched: number;
  watchedCount: number;
  listenedCount: number;
  watched: [string, number][];
  listened: [string, number][];
  allTimeWatched: [string, number][];
  allTimeListened: [string, number][];
}

export function youtubeInsights(acts: Act[], recentDays = 90): YouTubeInsightsResult {
  const yt = acts.filter(a => a.source === 'YouTube' || a.source === 'YouTube Music' || /Watched/i.test(a.verb));

  let maxTs = 0;
  for (let i = 0; i < acts.length; i++) {
    const ts = acts[i].ts;
    if (ts && ts > maxTs) maxTs = ts;
  }
  const now = maxTs || Date.now();
  const cutoff = now - recentDays * DAY;
  const recent = yt.filter(a => (a.ts ?? 0) >= cutoff);

  const videoRecent = recent.filter(a => a.channel && !isMusic(a));
  const musicRecent = recent.filter(a => a.channel && isMusic(a));

  const videoAllTime = yt.filter(a => a.channel && !isMusic(a));
  const musicAllTime = yt.filter(a => a.channel && isMusic(a));

  const top = (list: Act[], nameFn: (c: string) => string = c => c, n = 15): [string, number][] => {
    const m = new Map<string, number>();
    for (const a of list) {
      if (a.channel) {
        const k = nameFn(a.channel);
        if (k) m.set(k, (m.get(k) ?? 0) + 1);
      }
    }
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
  };

  return {
    totalWatched: yt.length,
    recentWatched: recent.length,
    watchedCount: videoRecent.length,
    listenedCount: musicRecent.length,
    watched: top(videoRecent, c => c),
    listened: top(musicRecent, cleanArtist),
    allTimeWatched: top(videoAllTime, c => c),
    allTimeListened: top(musicAllTime, cleanArtist),
  };
}
