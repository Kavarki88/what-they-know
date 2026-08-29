export function canonicalKey(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\b(Username|Name|Box|GO!|Overnight|Informer)?Username/gi, '')
    .replace(/[™®©]/g, '')
    .replace(/^@/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export interface Entity {
  key: string;
  display: string;
  forms: string[];
}

const JUNK_KEYS = new Set(['name', 'ad', 'g1x', 'box', 'go', 'username']);

export function dedupe(labels: string[]): Entity[] {
  const map = new Map<string, Entity>();
  for (const raw of labels) {
    const key = canonicalKey(raw);
    if (!key || key.length <= 1 || JUNK_KEYS.has(key)) continue;
    const existing = map.get(key);
    if (existing) {
      existing.forms.push(raw);
      existing.display = prettier(existing.display, raw);
    } else {
      map.set(key, { key, display: clean(raw), forms: [raw] });
    }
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

    if (host) {
      host.forms.push(...e.forms);
      host.display = prettier(host.display, e.display);
    } else {
      merged.push({ ...e });
    }
  }

  return merged;
}

function prettier(a: string, b: string): string {
  const score = (s: string) =>
    (/^@/.test(s) ? -2 : 0) +
    (/Username|Name/i.test(s) ? -3 : 0) +
    (/[A-Z]/.test(s) && /\s/.test(s) ? 2 : 0) +
    (/[™®©]/.test(s) ? 1 : 0);
  return score(b) > score(a) ? clean(b) : clean(a);
}

function clean(s: string): string {
  return s.replace(/^@/, '').replace(/\s+/g, ' ').trim();
}
