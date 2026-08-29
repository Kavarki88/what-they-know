import type { SynthData } from './phonePrompt';
import { project } from './project';
import { displayTitle } from './intent';

export interface VerdictItem {
  term: string;
  count: number;
  kind: string;
  next: string;
  ads: string;
}

export interface VerdictResult {
  headline: string;
  bullets: VerdictItem[];
  conclusion: string;
}

const META_PRIVACY = /what (do|does) .*(brands?|companies|google|meta).* know about me|ads? targeting me|why am i seeing this ad|data broker|opt out of ads/i;

export function buildVerdict(synth: SynthData): VerdictResult {
  const activeIntents = synth.intents.slice(0, 4);

  const bullets: VerdictItem[] = activeIntents.map(i => {
    const proj = project(i.term);
    return {
      term: displayTitle(i.term),
      count: i.recentCount,
      kind: i.kind || 'research',
      next: proj.next,
      ads: proj.ads
    };
  });

  const headline = `Is your phone listening? Almost certainly not — and here's the proof it doesn't need to.`;

  const metaSearchFound = (synth.acts || []).slice(0, 300).some(a => META_PRIVACY.test(a.text)) ||
                          (synth.looseSignals || []).some(s => META_PRIVACY.test(s));

  let conclusion = `When those ads appear in the coming weeks, you'll think "my phone must have heard me." It didn't. You searched your way here — and anyone holding this telemetry could have predicted your next few weeks without hearing a single word. And nothing here is listening to you either — that's the whole point. It only read the data you already had.`;

  if (metaSearchFound) {
    conclusion += `\n\nYou even searched "what do brands know about me" — this feature is the exact answer you were looking for.`;
  }

  return {
    headline,
    bullets,
    conclusion
  };
}
