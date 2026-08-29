export function clean(s: string): string {
  if (!s) return '';
  return s
    .replace(/&#0?39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#0?64;/g, '@')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#8230;/g, '')
    .replace(/&hellip;/g, '')
    .replace(/…/g, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/^@/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitFieldSoup(raw: string): string {
  if (!raw) return '';
  const m = raw.match(/(?:Username|Name|Box|GO!|Overnight|Informer)+(.+)$/i);
  const val = m ? m[1] : raw;
  return clean(val.replace(/[™®©]/g, ''));
}

export function cleanDisplayLabel(raw: string): string {
  const split = splitFieldSoup(raw);
  return clean(split);
}

export const JUNK = /^(name|ad|g\dx|box|go!?|username)$/i;

export function isJunk(raw: string): boolean {
  if (!raw) return true;
  const k = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
  return JUNK.test(k) || k.length <= 1;
}
