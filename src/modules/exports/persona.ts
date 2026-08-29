export interface PersonaParams {
  edu?: string;
  core: string;
  income?: string;
  tail: string[];
  topicCount: number;
  sources?: Set<'meta' | 'google'>;
  archivesCount?: number;
}

export function joinWithCommasAnd(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

export function renderPersona(p: PersonaParams): string {
  const eduPart = p.edu ? `${p.edu} ` : '';
  const prefix = p.archivesCount && p.archivesCount > 1
    ? `Across your ${p.archivesCount} uploaded exports, you look like a `
    : `To advertisers, you look like a `;

  let s = `${prefix}${eduPart}${p.core}`;
  if (p.income) s += ` with ${p.income}`;
  if (p.tail.length > 0) s += `, ${joinWithCommasAnd(p.tail)}`;
  s += `. Platforms have placed you in ${p.topicCount} interest categories.`;
  return s;
}

export interface PersonaSlots {
  location?: string;
  housing?: string;
  education?: string;
  income?: string;
  travel?: string;
  birthday?: string;
  relationship?: string;
  age?: string;
  employment?: string;
}

export function buildPersona(
  inferences: { label: string; kind: string }[],
  homeLocation: string | null,
  topicCount: number,
  _inMarket: string[],
  archivesCount = 1
): string | null {
  const slots: PersonaSlots = {};

  if (homeLocation) {
    slots.location = `${homeLocation} resident`;
  } else {
    slots.location = 'profiled user';
  }

  for (const { label, kind } of inferences) {
    if (kind === 'education' && !slots.education) {
      slots.education = /bachelor/i.test(label)
        ? 'college-educated'
        : /associate/i.test(label)
        ? 'college-educated (associate)'
        : 'college-educated';
    }
    if (kind === 'income' && !slots.income) {
      const match = label.match(/top\s*\d+%[-\s]*\d+%/i);
      slots.income = `a household income in the ${match ? match[0] : 'upper range'}`;
    }
    if (kind === 'travel' && !slots.travel) {
      slots.travel = 'a frequent international traveler';
    }
    if (kind === 'birthday' && !slots.birthday) {
      const match = label.match(/january|february|march|april|may|june|july|august|september|october|november|december/i);
      slots.birthday = `born in ${match ? match[0] : 'a known month'}`;
    }
    if (kind === 'relationship' && !slots.relationship) {
      const match = label.match(/single|married|in a relationship/i);
      slots.relationship = `currently ${match ? match[0].toLowerCase() : 'single'}`;
    }
    if (kind === 'housing' && !slots.housing) {
      slots.housing = 'a homeowner';
    }
  }

  const tail: string[] = [];
  if (slots.housing) tail.push(slots.housing);
  if (slots.travel) tail.push(slots.travel);
  if (slots.birthday) tail.push(slots.birthday);
  if (slots.relationship) tail.push(slots.relationship);

  return renderPersona({
    edu: slots.education,
    core: slots.location,
    income: slots.income,
    tail,
    topicCount,
    archivesCount
  });
}
