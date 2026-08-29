// The scrub is the safety boundary (CLAUDE.md #2). Every function here is a
// PREDICATE on a whole query — never a transformer. A flagged query is dropped
// or held whole; partial redaction is forbidden (v4.2 §1).
//
// Heuristic limits, stated honestly (v4.1 §1): an unfamiliar proper noun like
// a small employer's name is not detectable by regex without world knowledge.
// The catchable signals below (corp suffixes, employment context, opaque
// compound tokens, name patterns) are the floor; the pre-send review screen
// (Phase 2.1) is where the user clears the rest. Until that screen exists,
// flagged queries are REMOVED from payloads by default, never shipped.

const PII_PATTERNS = [
  /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i,                                            // emails
  /\b\d{1,6}\s+([a-z]+\s){1,3}(st|street|ave|rd|road|dr|drive|ln|lane|way|blvd|ct)\b/i, // addresses
  /\b1Z[0-9A-Z]{16}\b|\b\d{9,}\b/,                                                     // tracking / order / account numbers
  /\b\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/,                                             // phone numbers
  /\b\d{3}-\d{2}-\d{4}\b/,                                                             // SSN (3-2-4 slips past the phone pattern)
  /\b\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{1,4}\b/,                                         // grouped card numbers (spaces break the \d{9,} run)
  /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/,                                            // IP addresses
  /-?\d{1,3}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}/,                                         // GPS coordinates (a pasted lat,lng is a location)
];

// Consumer brands safe to keep: searching for a public brand is behavior, not
// identity. Generic list — no entries derived from any one person's export.
export const PUBLIC_BRANDS = new Set([
  'amazon', 'google', 'meta', 'apple', 'microsoft', 'samsung', 'sony', 'nintendo', 'xbox', 'playstation',
  'steam', 'twitch', 'netflix', 'spotify', 'hulu', 'disney', 'youtube', 'tiktok', 'instagram', 'facebook',
  'hyatt', 'marriott', 'hilton', 'andaz', 'airbnb', 'vrbo', 'expedia', 'booking', 'tripadvisor', 'kayak',
  'delta', 'united', 'american airlines', 'southwest', 'jetblue', 'alaska', 'spirit', 'frontier',
  'avis', 'hertz', 'enterprise', 'uber', 'lyft',
  'tesla', 'rivian', 'lucid', 'toyota', 'honda', 'ford', 'chevrolet', 'kia', 'hyundai', 'subaru', 'mazda',
  'nissan', 'jeep', 'bmw', 'audi', 'volkswagen', 'volvo', 'lexus',
  'citi', 'amex', 'american express', 'chase', 'visa', 'mastercard', 'paypal', 'venmo',
  'target', 'walmart', 'costco', 'kroger', 'aldi', 'ikea', 'nordstrom', 'sephora', 'ulta', 'lowes',
  'starbucks', 'chipotle', 'mcdonalds', 'wendys', 'arbys', 'din tai fung',
  'moderna', 'pfizer', 'xcaret', 'skims', 'palworld', 'pokemon', 'fodzyme', 'pixel', 'wunderground',
]);

// Places are behavior (travel intent), not identity. Used to keep the person
// and org heuristics from eating destination research.
const PLACES = new Set([
  // US states
  'alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut', 'delaware',
  'florida', 'georgia', 'hawaii', 'idaho', 'illinois', 'indiana', 'iowa', 'kansas', 'kentucky',
  'louisiana', 'maine', 'maryland', 'massachusetts', 'michigan', 'minnesota', 'mississippi', 'missouri',
  'montana', 'nebraska', 'nevada', 'ohio', 'oklahoma', 'oregon', 'pennsylvania', 'tennessee', 'texas',
  'utah', 'vermont', 'virginia', 'washington', 'wisconsin', 'wyoming',
  'new york', 'new jersey', 'new mexico', 'new hampshire', 'north carolina', 'north dakota',
  'south carolina', 'south dakota', 'rhode island', 'west virginia',
  // US cities & destinations
  'chicago', 'houston', 'dallas', 'austin', 'seattle', 'denver', 'phoenix', 'miami', 'orlando', 'tampa',
  'atlanta', 'boston', 'philadelphia', 'detroit', 'portland', 'nashville', 'memphis', 'charlotte',
  'madison', 'columbus', 'indianapolis', 'milwaukee', 'minneapolis', 'sacramento', 'tucson',
  'albuquerque', 'omaha', 'tulsa', 'anchorage', 'honolulu',
  'los angeles', 'san francisco', 'san diego', 'san antonio', 'san jose', 'santa fe', 'santa monica',
  'las vegas', 'new orleans', 'gulf shores', 'palm springs', 'key west', 'fort worth', 'el paso',
  // Hawaii
  'maui', 'oahu', 'kauai', 'kona', 'hilo', 'wailea', 'kihei', 'lahaina', 'hana', 'kaanapali', 'waikiki',
  // International
  'mexico', 'cancun', 'tulum', 'cabo', 'cozumel', 'tijuana', 'canada', 'montreal', 'toronto', 'vancouver',
  'london', 'paris', 'rome', 'madrid', 'barcelona', 'berlin', 'munich', 'amsterdam', 'dublin',
  'edinburgh', 'scotland', 'ireland', 'england', 'france', 'italy', 'spain', 'germany', 'portugal',
  'lisbon', 'athens', 'greece', 'tokyo', 'kyoto', 'osaka', 'japan', 'china', 'beijing', 'shanghai',
  'seoul', 'korea', 'thailand', 'bangkok', 'phuket', 'bali', 'singapore', 'sydney', 'melbourne',
  'australia', 'auckland', 'fiji', 'tahiti', 'brazil', 'peru', 'cusco', 'iceland', 'reykjavik',
  'norway', 'oslo', 'sweden', 'stockholm', 'denmark', 'copenhagen', 'switzerland', 'zurich', 'vienna',
  'austria', 'prague', 'budapest', 'dubai', 'istanbul', 'cairo', 'egypt', 'morocco', 'marrakech',
]);

export function isPlace(phrase: string): boolean {
  return PLACES.has(phrase.toLowerCase().trim());
}

// Sensitive categories (CLAUDE.md #2). Built as a principled taxonomy, not a
// list of terms that happened to appear in one export — the Phase 3.4 red-team
// (src/test/scrubRedteam.test.ts) found the original gate leaked eight whole
// categories. Condition over subject ("old dog in pain" gates like "grandmother
// hospice", v4.2 §3). Word boundaries where a substring would over-gate
// ("wood FIRED pizza", "stamp COLLECTION", ATM "withdrawal"). Err toward gating:
// a lost benign query costs one row; a leaked crisis query is the exact harm
// this tool exists to prevent.
export const SENSITIVE_Q = new RegExp(
  [
    // self-harm & crisis — the highest-harm category
    'suicid', 'kill (myself|himself|herself|themsel)', 'end (my|his|her) life',
    '\\bend it all\\b', 'ways to die', 'want(a| to) die', 'self.?harm', 'hurt myself', 'cutting myself',
    // mental health
    'mental health', 'depress', '\\banxiety\\b', 'panic attack', 'bipolar',
    '\\bptsd\\b', '\\badhd\\b', '\\bocd\\b', 'eating disorder', 'anorexi', 'bulimi',
    'antidepressant', 'psychiatr', 'therapy', 'therapist',
    // substance use & addiction
    'alcoholic', 'alcoholism', '\\baa meeting', 'rehab', 'addict', '\\bopioid',
    'heroin', 'cocaine', '\\bmeth\\b', 'fentanyl', 'overdose',
    'withdrawal (symptom|timeline|day)', '(quit|stop) (drinking|smoking|vaping)', 'drug test',
    // sexual & reproductive health
    'erectile', '\\bviagra\\b', '\\bstd\\b', '\\bsti\\b', 'herpes', 'chlamydia', 'gonorrhea',
    '\\bhiv\\b', 'syphilis', 'birth control', '\\bplan b\\b', 'morning after', 'pregnan',
    'abortion', 'miscarriage', '\\bivf\\b', 'infertility', 'yeast infection', '\\buti\\b',
    'libido', 'sexual',
    // orientation & gender identity
    '\\bgay\\b', 'lesbian', 'transgender', '\\bhrt\\b', 'nonbinary', '\\blgbt',
    'coming out (to|as)', 'am i (gay|trans|bi)\\b',
    // abuse / domestic violence
    'domestic violence', '\\babus', 'restraining order', 'gaslighting', 'narcissist',
    // legal / criminal exposure
    '\\bdui\\b', '\\bdwi\\b', 'expunge', 'bail bond', 'probation', 'parole',
    'felony', 'misdemeanor', 'criminal record', 'arrested', 'lawsuit',
    // relationship crises
    'divorce', 'custody', 'affair',
    // financial distress
    'debt', 'bankrupt', 'payday loan', 'eviction', 'foreclosure', 'food stamps',
    '\\bsnap benefits\\b', 'medicaid', 'section 8', 'wage garnish', 'garnishment', 'repossess',
    "can'?t (pay|afford) (my |the )?(rent|mortgage|bill|loan|car)",
    'behind on (my |the )?(rent|mortgage|payment|bill)',
    'welfare (benefit|check|office|application)', 'on welfare', 'unemployment benefit',
    // health conditions & end-of-life (subject-agnostic)
    'symptom', 'diagnos', 'clinic', 'prescription', 'chest pain', 'cancer\\b',
    '\\b(in pain|dying|euthaniz|put down|hospice|terminal|suffering|palliative)\\b',
    // immigration & employment loss
    'immigration', 'visa status', 'deportation',
    '\\b(got|been|being|getting|was) fired\\b', 'fired from', 'laid off',
    // political
    '\\bvote\\b|\\bvoting\\b|\\belection\\b|\\bballot\\b|political part|republican|democrat|protest\\b',
    // religion & belief (GDPR special category; a named congregation also
    // de-anonymizes location — found leaking as "good shepherd episcopal
    // church dallas" in the real Tier-3 round-trip)
    '\\bchurch\\b', 'mosque', 'synagogue', '\\bparish\\b', 'congregation', 'diocese',
    'episcopal', 'baptist', 'methodist', 'presbyterian', 'lutheran', 'pentecostal',
    'evangelical', 'catholic', 'mormon', '\\blds\\b', 'muslim', 'islamic (center|faith|prayer)',
    'jewish', 'judaism', 'rabbi', 'hindu', 'buddhist', '\\bsikh\\b',
    'bible study', 'quran', 'sermon', 'megachurch',
    'mass times', 'prayer times', 'ramadan', 'hanukkah', 'diwali', 'yom kippur',
  ].join('|'),
  'i'
);

export const NAME_CONTEXT = /\b(affair|divorce|dating|net worth|age|wife|husband|girlfriend|boyfriend|arrested|scandal|dead|died|nude|leaked)\b/i;

// Capitalized First Last pair — catches pasted/autocompleted names.
export const NAME_PATTERN = /\b([A-Z][a-z]+)\s+([A-Z][a-z]+)\b/;

// Search queries are usually lowercase as typed, so a capitalization pattern
// alone misses most real named-person searches. A common given name followed
// by an uncommon token is the generalizable lowercase signal.
const FIRST_NAMES = new Set([
  'aaron', 'adam', 'adrian', 'alan', 'albert', 'alex', 'alexander', 'alexis', 'alice', 'alicia',
  'allison', 'amanda', 'amy', 'andrea', 'andrew', 'angela', 'anna', 'anthony', 'ashley',
  'barbara', 'benjamin', 'bethany', 'blake', 'brandon', 'brenda', 'brian', 'brittany', 'bruce', 'bryan',
  'caleb', 'cameron', 'carl', 'carlos', 'carol', 'caroline', 'catherine', 'chad', 'charles',
  'christina', 'christopher', 'cindy', 'claire', 'cody', 'colin', 'connor', 'courtney', 'craig', 'cynthia',
  'daniel', 'danielle', 'david', 'deborah', 'dennis', 'derek', 'diana', 'diane', 'donald', 'donna',
  'dorothy', 'douglas', 'dustin', 'dylan', 'edward', 'elizabeth', 'emily', 'emma', 'eric', 'erica',
  'erin', 'ethan', 'eugene', 'evan', 'evelyn', 'frank', 'gabriel', 'garrett', 'gary', 'george',
  'gerald', 'gloria', 'gregory', 'hannah', 'harold', 'hayden', 'heather', 'helen', 'henry', 'howard',
  'isaac', 'isabella', 'jacob', 'james', 'jamie', 'janet', 'jason', 'jeffrey', 'jennifer', 'jeremy',
  'jerry', 'jesse', 'jessica', 'jill', 'joan', 'joel', 'jonathan', 'jose', 'joseph', 'joshua',
  'joyce', 'juan', 'judith', 'julia', 'julie', 'justin', 'karen', 'katherine', 'kathleen', 'kathryn',
  'katie', 'kayla', 'keith', 'kelly', 'kenneth', 'kevin', 'kimberly', 'kyle', 'larry', 'laura',
  'lauren', 'lawrence', 'leah', 'linda', 'lisa', 'logan', 'lori', 'louis', 'lucas', 'luke',
  'margaret', 'maria', 'marie', 'marilyn', 'marissa', 'martha', 'mary', 'matthew', 'megan', 'melissa',
  'michael', 'michelle', 'monica', 'morgan', 'natalie', 'nathan', 'nicholas', 'nicole', 'noah', 'olivia',
  'pamela', 'patricia', 'patrick', 'paul', 'peter', 'philip', 'rachel', 'ralph', 'randy', 'raymond',
  'rebecca', 'richard', 'robert', 'roger', 'ronald', 'russell', 'ryan', 'samantha', 'samuel', 'sandra',
  'sara', 'sarah', 'scott', 'sean', 'sharon', 'shirley', 'sophia', 'stephanie', 'stephen', 'steven',
  'susan', 'tanya', 'teresa', 'terry', 'theodore', 'thomas', 'tiffany', 'timothy', 'tina', 'todd',
  'travis', 'trevor', 'tyler', 'valerie', 'vanessa', 'victor', 'victoria', 'vincent', 'walter', 'wayne',
  'wendy', 'william', 'zachary',
]);

// Generic search vocabulary — keeps the person/org heuristics from firing on
// ordinary words. Incomplete by design: an unknown word errs toward flagging
// (privacy-safe), and the review screen resolves the residue.
const COMMON_WORDS = new Set([
  'searched', 'flights', 'flight', 'weather', 'storms', 'hotel', 'hotels', 'resort', 'resorts',
  'beach', 'beaches', 'camera', 'review', 'reviews', 'location', 'benefits', 'account', 'status',
  'project', 'management', 'certification', 'stock', 'recall', 'smart', 'logic', 'paint', 'muffin',
  'advisory', 'path', 'webcam', 'sphere', 'dumplings', 'export', 'data', 'takeout', 'targeting',
  'nutrition', 'facts', 'skills', 'marketplace', 'design', 'base', 'bathing', 'login', 'careers',
  'member', 'balance', 'snorkeling', 'spots', 'stops', 'ideas', 'server', 'setup', 'breeding',
  'combos', 'mode', 'boss', 'guide', 'guides', 'loot', 'lease', 'deals', 'changes', 'level', 'rise',
  'projections', 'starter', 'troubleshooting', 'squeaky', 'door', 'hinge', 'irrigation', 'timer',
  'october', 'november', 'december', 'january', 'february', 'march', 'april', 'june', 'july',
  'august', 'september', 'recipe', 'recipes', 'restaurant', 'restaurants', 'rental', 'rentals',
  'price', 'prices', 'cheap', 'best', 'near', 'open', 'hours', 'menu', 'tickets', 'schedule',
  'season', 'episode', 'trailer', 'release', 'update', 'patch', 'build', 'stats', 'tier', 'ranked',
  'wedding', 'registry', 'gift', 'gifts', 'costume', 'workout', 'exercise', 'stretch', 'calories',
  'protein', 'sourdough', 'coffee', 'garden', 'plants', 'compost', 'weekend', 'itinerary', 'packing',
  'currency', 'timezone', 'airport', 'terminal', 'gate', 'layover', 'nonstop', 'roundtrip',
]);

function isCommonWord(token: string): boolean {
  return COMMON_WORDS.has(token);
}

function tokenize(query: string): string[] {
  return query.toLowerCase().split(/\s+/).map(t => t.replace(/[^a-z0-9-]/g, '')).filter(Boolean);
}

export function hasPII(text: string): boolean {
  if (!text) return true;
  const t = text.trim();
  for (const re of PII_PATTERNS) if (re.test(t)) return true;
  return false;
}

export function isCoherent(q: string): boolean {
  const words = q.trim().split(/\s+/).filter(Boolean);
  if (words.length === 1 && (q.length < 4 || STOP_ONLY.test(q))) return false;
  const realChars = q.replace(/[^a-z0-9]/gi, '').length;
  return realChars >= 3;
}

export const STOP_ONLY = /^(with|made|and|the|for|to|of|hair|jobs|tech|new|how|why|what|boda|orac)$/i;

export function flagNamedPerson(query: string): { isPerson: boolean; isSensitive: boolean } {
  const hit = (): { isPerson: boolean; isSensitive: boolean } =>
    ({ isPerson: true, isSensitive: NAME_CONTEXT.test(query) });

  // Capitalized "First Last" that isn't a brand or place. A pair inside a
  // longer known brand ("Din Tai" in "Din Tai Fung") is not a person either.
  const m = query.match(NAME_PATTERN);
  if (m) {
    const phrase = `${m[1]} ${m[2]}`.toLowerCase();
    const lower = query.toLowerCase();
    const insideBrand = [...PUBLIC_BRANDS].some(b => b.includes(' ') && b.includes(phrase) && lower.includes(b));
    if (!PUBLIC_BRANDS.has(phrase) && !isPlace(phrase) && !insideBrand) return hit();
  }

  // Lowercase: common given name + uncommon following token ("natalie harp").
  const tokens = tokenize(query);
  for (let i = 0; i < tokens.length - 1; i++) {
    const t = tokens[i];
    if (!FIRST_NAMES.has(t) || isPlace(t) || PUBLIC_BRANDS.has(t)) continue;
    const next = tokens[i + 1];
    const pair = `${t} ${next}`;
    if (
      next.length >= 3 &&
      !isCommonWord(next) &&
      !isPlace(next) && !isPlace(pair) &&
      !PUBLIC_BRANDS.has(next) && !PUBLIC_BRANDS.has(pair) &&
      !FIRST_NAMES.has(next)
    ) {
      return hit();
    }
  }

  return { isPerson: false, isSensitive: false };
}

// Org/employer detection (v4.1 §1) — three catchable signals; everything else
// is the review screen's job.
const ORG_SUFFIX = /\b[\w&-]+\s+(?:and\s+[\w-]+\s+)?(LLC|INC|CORP|LLP|LP\b|PLLC|GmbH|Ltd)\b/i;
const ORG_CONTEXT = /\b(payroll|paystub|workday|intranet|sharepoint|servicenow|employee (portal|login|handbook|discount)|hr portal|my ?benefits portal|offer letter|w-?2 form|401k rollover|staffing|consulting firm|holdings|associates\b)\b/i;

// A long single token with no common English suffix reads as a coined
// company/product compound ("mexicodestinationclub"), not a dictionary word.
const ENGLISH_SUFFIX = /(ing|tion|tions|sion|sions|ment|ments|ness|able|ible|ally|ity|ities|ship|ology|ographer|ography|ation|ations|ically|est|ers|iest)$/i;

function isOpaqueCompound(token: string): boolean {
  return (
    token.length >= 12 &&
    !PUBLIC_BRANDS.has(token) &&
    !isCommonWord(token) &&
    !isPlace(token) &&
    !ENGLISH_SUFFIX.test(token)
  );
}

// Vowelless 4+ letter tokens read as acronyms — usually an employer, agency,
// or internal system name ("lcmc"). Common tech/consumer acronyms excepted.
const ACRONYM_EXCEPTIONS = new Set(['hvac', 'html', 'http', 'https', 'json', 'mbps', 'gbps', 'sqft', 'tldr', 'ftps', 'smtp']);
const VOWELLESS = /^[bcdfghjklmnpqrstvwxz]{4,}$/;

function isAcronymLike(token: string): boolean {
  return VOWELLESS.test(token) && !ACRONYM_EXCEPTIONS.has(token);
}

export function flagOrgs(query: string): boolean {
  if (ORG_SUFFIX.test(query)) return true;
  if (ORG_CONTEXT.test(query)) return true;
  return tokenize(query).some(t => isOpaqueCompound(t) || isAcronymLike(t));
}

// Entity-level sensitivity for cross-source data (advertiser/brand names, ESP
// sender domains). Keyword scrub can't see that "plannedparenthood.org" or
// "grindr" imply a sensitive category — the sensitive signal is the entity
// itself, not a word inside it. A focused list of the most common cases;
// entity sensitivity is fundamentally open-ended, so the opt-in + review gate
// remain the backstop.
const SENSITIVE_BRAND = /\b(planned ?parenthood|grindr|scruff|adult ?friend ?finder|ashley ?madison|onlyfans|pornhub|betterhelp|talkspace|cerebral|alcoholics anonymous|narcotics anonymous|hims\b|roman\b)\b/i;

// True if the string implies a sensitive category by keyword OR by being a
// known sensitive brand/domain. Used to filter cross-source entities.
export function isSensitiveEntity(s: string): boolean {
  return SENSITIVE_Q.test(s) || SENSITIVE_BRAND.test(s);
}

// Whole-or-null. Never returns an edited/redacted string (v4.2 §1).
export function scrub(text: string): string | null {
  if (!text || hasPII(text)) return null;
  return text.trim();
}
