import { joinWithCommasAnd } from './persona';
import type { Inference } from './inference';

export function googlePersona(infs: Inference[], corpus: { source: string; count: number }[]): string | null {
  const top = infs.filter(i => !i.sensitive).slice(0, 5);
  if (!top.length) return null;
  const vol = corpus.sort((a, b) => b.count - a.count).slice(0, 3)
    .map(s => `${fmt(s.count)} ${s.source} actions`);
  const labels = top.map(i => i.label.toLowerCase());
  return `From ${joinWithCommasAnd(vol)}, a profiler could infer you're a ${joinWithCommasAnd(labels)} — each backed by hundreds of your own actions.`;
}

const fmt = (n: number) => n >= 1000 ? `${Math.round(n / 1000)}K` : `${n}`;
