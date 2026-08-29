export interface Corroboration {
  trait: string;
  metaProof: string;
  googleProof: string;
}

export interface FusedProfileResult {
  unifiedPersona: string;
  corroborations: Corroboration[];
}

export function fuse(metaPersonaText: string | null, googleInferences: { label: string }[], googleIntents: { term: string; kind?: string | null }[]): FusedProfileResult | null {
  if (!metaPersonaText) return null;

  const topGoogleBehaviors = googleInferences ? googleInferences.slice(0, 4).map(i => i.label.toLowerCase()).join(', ') : '';
  const topIntent = googleIntents && googleIntents.length > 0 ? googleIntents[0] : null;

  const intentPhrase = topIntent
    ? `, and right now you appear to be ${topIntent.kind ? topIntent.kind : `actively researching "${topIntent.term}"`}.`
    : '.';

  const unifiedPersona = `${metaPersonaText} Your Google activity adds behavioral depth: ${topGoogleBehaviors}${intentPhrase}`;

  const corroborations: Corroboration[] = [];

  if (/travel/i.test(metaPersonaText) && (googleInferences.some(i => /travel/i.test(i.label)) || googleIntents.some(i => /trip|travel|maui|cancun/i.test(i.term)))) {
    corroborations.push({
      trait: 'Frequent Traveler',
      metaProof: 'Meta demographic classification',
      googleProof: 'Google activity corroborates active travel planning'
    });
  }

  return {
    unifiedPersona,
    corroborations
  };
}
