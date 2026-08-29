import type { Inference } from './inference';
import type { TermIntent } from './intent';
import { displayTitle } from './intent';
import { scrub, SENSITIVE_Q, hasPII, flagNamedPerson, flagOrgs } from './scrub';
import { screen } from './phonePromptRaw';

import type { Act } from './myActivity';

export interface SynthData {
  personaText: string | null;
  intents: TermIntent[];
  inferences: Inference[];
  youtube?: string[];
  music?: string[];
  looseSignals?: string[];
  acts?: Act[];
}

// Cluster terms are derived from UNSCRUBBED queries, so a card title can
// itself be an org or person name. Same privacy predicates as screen(), minus
// the coherence backstop (short terms like "ev9" are legitimate titles).
function titleSafe(term: string, includeSensitive: boolean): boolean {
  if (!term || hasPII(term)) return false;
  if (flagNamedPerson(term).isPerson) return false;
  if (!includeSensitive && SENSITIVE_Q.test(term)) return false;
  return !flagOrgs(term);
}

export function buildPrompt(synth: SynthData, includeSensitive = false): string {
  const activeInferences = synth.inferences.filter(i => includeSensitive || !i.sensitive);

  // Every query that leaves through this prompt passes the same full screen
  // as the raw-query path — whole query or nothing (v4.1 §3, v4.2 §1).
  const intentBlocks = synth.intents
    .filter(i => titleSafe(i.term, includeSensitive))
    .slice(0, 5)
    .map(i => {
      const rawQueries = i.evidence
        .map(e => screen(e.text, { includeSensitive }))
        .filter((d): d is { keep: true; text: string } => d.keep)
        .map(d => d.text);

      const qStr = rawQueries.slice(0, 8).join(', ');
      const vel = `${i.recentCount} searches over ${i.recentDays} days, ${i.lift > 2 ? 'accelerating' : 'steady'}`;
      return `- ${displayTitle(i.term)} [${vel}]: ${qStr || displayTitle(i.term)}`;
    }).join('\n');

  const filteredLoose = (synth.looseSignals || []).filter(q => screen(q, { includeSensitive }).keep);

  // Channel/artist names are consumption behavior (public creators), kept —
  // but still PII-whole-dropped in case an export mangles a personal string in.
  const channels = (synth.youtube || []).map(scrub).filter((c): c is string => Boolean(c));
  const artists = (synth.music || []).map(scrub).filter((m): m is string => Boolean(m));

  const traitStrings = activeInferences.slice(0, 8).map(t => t.label.toLowerCase()).join(', ');

  const promptLines = [
    `Here is raw behavioral evidence from my own device — scrubbed of names, addresses, emails, and account numbers, but with the actual search terms kept.`,
    ``,
    `RECENT ACTIVITY (last 30 days), with actual queries:`,
    intentBlocks || `- General research spikes`,
    ``,
    filteredLoose.length ? `OTHER RECENT SEARCHES (uncategorized): ${filteredLoose.slice(0, 12).join(', ')}` : ``,
    channels.length ? `CHANNELS I WATCH: ${channels.slice(0, 10).join(', ')}` : ``,
    artists.length ? `MUSIC I LISTEN TO: ${artists.slice(0, 10).join(', ')}` : ``,
    `STANDING INTERESTS: ${traitStrings || 'broad online interests'}`,
    ``,
    `Don't just repeat these back — cross-reference them. Predict:`,
    `1. Specifically what I'll buy or book, and roughly when.`,
    `2. What life events or plans this evidence implies that I haven't stated.`,
    `3. The exact ads I'll start seeing, and which combination of signals reveals each.`,
    `4. What you can infer about me that isn't obvious from any single search.`,
  ];

  return promptLines.filter(Boolean).join('\n');
}
