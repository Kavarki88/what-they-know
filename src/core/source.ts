import type { Source } from './types';

export function detectSource(paths: string[]): Source {
  const p = paths.join('\n').toLowerCase();
  if (/ads_information|off_of_facebook|your_activity_off|apps_and_websites|personal_information|your_instagram_activity/.test(p)) return 'meta';
  if (/(^|\/)takeout\/|my ?activity|location history|records\.json/.test(p)) return 'google';
  return 'unknown';
}

export const SECTIONS_BY_SOURCE: Record<Source, string[]> = {
  meta:   ['persona', 'inferences', 'offMeta', 'advertisers', 'health', 'locations'],
  google: ['locations', 'searchHistory', 'adsSeen'],
  unknown: [],
};

export function canPopulate(source: Source, section: string): boolean {
  return SECTIONS_BY_SOURCE[source]?.includes(section) ?? false;
}
