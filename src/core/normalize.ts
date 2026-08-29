import type { Entity } from './types';
import { clean } from './splitLabels';

export { clean };

export function canonicalKey(raw: string): string {
  return raw
    .replace(/\b(Username|Name|Box|GO!|Overnight|Informer)?Username/gi, '')
    .replace(/[™®©]/g, '')
    .replace(/^@/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function prettier(a: string, b: string): string {
  const score = (s: string) =>
    (/^@/.test(s) ? -2 : 0) +
    (/Username|Name/i.test(s) ? -3 : 0) +
    (/[A-Z]/.test(s) && /\s/.test(s) ? 2 : 0) +
    (/[™®©]/.test(s) ? 1 : 0);
  return score(b) > score(a) ? clean(b) : clean(a);
}

export function dedupe(labels: string[]): Entity[] {
  const map = new Map<string, Entity>();
  for (const raw of labels) {
    const key = canonicalKey(raw);
    if (!key) continue;
    const e = map.get(key);
    if (e) { e.forms.push(raw); e.display = prettier(e.display, raw); }
    else map.set(key, { key, display: clean(raw), forms: [raw] });
  }
  return [...map.values()];
}

export function fuzzyMerge(entities: Entity[]): Entity[] {
  const sorted = [...entities].sort((a, b) => a.key.length - b.key.length);
  const merged: Entity[] = [];
  for (const e of sorted) {
    const host = merged.find(m =>
      m.key.length >= 5 && (e.key.startsWith(m.key) || m.key.startsWith(e.key))
    );
    if (host) { host.forms.push(...e.forms); host.display = prettier(host.display, e.display); }
    else merged.push({ ...e });
  }
  return merged;
}
