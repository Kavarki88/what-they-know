export function splitFieldSoup(raw: string): string {
  if (!raw) return '';
  const match = raw.match(/(?:Username|Name|Box|GO!|Overnight|Informer)+(.+)$/i);
  const val = match ? match[1] : raw;
  return val.replace(/[™®©]/g, '').trim();
}

const JUNK_REGEX = /^(name|ad|g\dx|box|go!?|username)$/i;

export function isJunkToken(raw: string): boolean {
  if (!raw || raw.length <= 1) return true;
  const clean = raw.replace(/[^a-z0-9]/gi, '').toLowerCase();
  return JUNK_REGEX.test(clean);
}

export function cleanDisplayLabel(raw: string): string {
  const split = splitFieldSoup(raw);
  return split.replace(/^@/, '').trim();
}
