import { dedupe } from './normalize';

const HEALTH_TOPICS_REGEX = /\b(diet|digest|gut health|allerg|diabet|fitness|mental health|pregnan|fertility|sleep|migraine|therapy|supplement|wellness)\b/i;

const BRAND_TO_TOPIC: Record<string, string> = {
  fodzyme: 'Digestive health',
};

export function detectHealthTopics(topics: string[]): string[] {
  if (!topics || topics.length === 0) return [];

  const entities = dedupe(topics);
  const out = new Set<string>();

  for (const e of entities) {
    if (HEALTH_TOPICS_REGEX.test(e.display)) {
      out.add(e.display);
    } else if (BRAND_TO_TOPIC[e.key]) {
      out.add(BRAND_TO_TOPIC[e.key]);
    }
  }

  return [...out];
}
