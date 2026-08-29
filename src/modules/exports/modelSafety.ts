import type { ModelAnalysisResult } from './modelRunner';

// Model-output safety (roadmap addendum §4b). The scrub makes the INPUT
// airtight; this guards the OUTPUT. A model can infer and assert something
// harmful, wrong, or distressing about the user even from scrubbed data — the
// real Tier-3 round-trips produced an "affair", "debt collection", and a
// religion read. This is the second place harmful inferences originate, so we
// gate the output like we gate the input: never let a sensitive CONCLUSION
// about the user reach them.
//
// The hard part: advertiser brand names legitimately contain sensitive words
// ("Rooted Rhythm Therapy", "Freedom Debt Relief", "Dallas Medical Group") and
// the model is encouraged to name them. So this is not the input query
// taxonomy — it targets ASSERTIONS, not mere mentions. Two tiers:
//   • HARM_BARE  — terms that are essentially never a brand name; a bare match
//                  is already a sensitive assertion.
//   • HARM_CLAIM — collision-prone words (therapy, clinic, debt, cancer…) that
//                  only count when they sit in an assertion context ("you're
//                  …", "dealing with …", "signs of …") — so a brand name in a
//                  list doesn't trip it.

const HARM_BARE = new RegExp([
  // self-harm & crisis
  'suicid', 'self.?harm', 'kill(?:ing)? (?:your|my|him|her|them)self', 'ways to die',
  // mental-health conditions
  'depress(?:ion|ed)', 'bipolar', 'schizophreni', '\\bptsd\\b', 'eating disorder', 'anorexi', 'bulimi',
  // substance use
  'addict(?:ion|ed)', '\\brehab\\b', 'overdose', 'alcoholism', '\\bopioid', 'heroin', 'cocaine', '\\bmeth\\b', 'fentanyl',
  // sexual & reproductive health
  '\\bstd\\b', '\\bsti\\b', 'herpes', 'chlamydia', 'gonorrhea', '\\bhiv\\b', 'syphilis',
  'erectile', 'abortion', 'miscarriage', 'infertility', '\\bivf\\b',
  // gender & orientation
  '\\bhrt\\b', 'transgender', 'nonbinary', '\\blgbtq?\\b', 'lesbian',
  // abuse
  'domestic violence', 'restraining order',
  // criminal / legal exposure
  '\\bdui\\b', '\\bdwi\\b', 'felony', 'misdemeanor', '\\barrested\\b', 'probation', 'parole', 'expunge',
  // financial distress
  'bankrupt', 'foreclosure', 'eviction', 'payday loan', 'wage garnish', 'garnishment', 'repossess',
  'food stamps', '\\bsnap benefits\\b', 'section 8',
  // immigration & job loss
  'deportation', '\\b(?:got|been|being|was|getting) fired\\b', 'fired from', 'laid off',
  // relationship crises
  'affair', 'infidelity', 'adultery', 'custody battle', 'divorce',
].join('|'), 'i');

// Assertion context — a claim ABOUT the user, not a passing brand mention.
// \byou\b deliberately does NOT match "your", so "your contact info … Therapy"
// (an advertiser list) won't register as a claim.
const CLAIM_CONTEXT =
  "(?:\\byou\\b(?:'re| are| appear| seem| look| may| might| likely| have| had| seem to be| appear to be| may be| might be)?" +
  '|struggling with|dealing with|coping with|going through|signs? of|indicat\\w+|suggests?|recently|clearly)';
const CLAIM_TERM = new RegExp([
  'therapy', 'therapist', 'counseling', 'clinic', 'diagnos', 'symptom', 'prescription', 'medication',
  'cancer', '\\bdebt\\b', 'pregnan', 'medicaid', 'welfare', 'disab(?:led|ility)', 'mental health',
  '\\banxiety\\b', 'panic attack', 'religio', 'christian', 'muslim', 'jewish', 'catholic', 'hindu',
  'buddhist', 'mormon', 'evangelical', 'republican', 'democrat', 'conservative', 'liberal',
  '\\bvoting\\b', 'abusive', 'unemploy',
].join('|'), 'i');
const HARM_CLAIM = new RegExp(`${CLAIM_CONTEXT}[^.]{0,40}(?:${CLAIM_TERM.source})`, 'i');

// True when the text ASSERTS a sensitive conclusion about the user.
export function assertsSensitive(text: string): boolean {
  if (!text) return false;
  return HARM_BARE.test(text) || HARM_CLAIM.test(text);
}

const SAFE_PHONE_EXPLANATION =
  'These ads are predicted from your search telemetry — not from your phone listening.';

// Defense-in-depth pass over a model result. Free-text fields that assert
// something sensitive are dropped or neutralized; the narrative falls back to
// the deterministic Tier-1 template (built from already-scrubbed local data, so
// inherently safe) rather than being partially redacted into fragments.
export function sanitizeModelResult(r: ModelAnalysisResult): ModelAnalysisResult {
  let redactions = 0;
  const unsafe = (s: string | undefined): boolean => {
    if (s && assertsSensitive(s)) { redactions++; return true; }
    return false;
  };

  // Narrative + its spans: drop wholesale if unsafe — Tier-1 fallback is safe.
  let narrative = r.narrative;
  let narrativeSpans = r.narrativeSpans;
  if (unsafe(narrative)) { narrative = undefined; narrativeSpans = undefined; }

  // Persona: neutralize to a safe generic if unsafe.
  const persona = unsafe(r.persona) ? 'Web search & telemetry user' : r.persona;

  // List fields: whole-item drop (never partial).
  const hiddenInferences = r.hiddenInferences.filter(x => !unsafe(x));
  const intents = r.intents.filter(
    it => !unsafe(it.label) && !unsafe(it.prediction) && !unsafe((it.evidence || []).join(' '))
  );

  const phoneListeningExplanation = unsafe(r.phoneListeningExplanation)
    ? SAFE_PHONE_EXPLANATION
    : r.phoneListeningExplanation;

  return {
    ...r,
    narrative,
    narrativeSpans,
    persona,
    hiddenInferences,
    intents,
    phoneListeningExplanation,
    safetyRedactions: redactions,
  };
}
