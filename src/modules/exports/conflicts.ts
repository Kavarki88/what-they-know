export interface InferenceItem {
  label: string;
  kind?: string;
}

const CONFLICT_SLOTS: Record<string, RegExp> = {
  relationship: /\b(single|married|in a relationship|divorced)\b/i,
};

export function findConflicts(inferences: InferenceItem[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};

  for (const [slot, re] of Object.entries(CONFLICT_SLOTS)) {
    const hits = Array.from(
      new Set(
        inferences
          .map(i => i.label)
          .filter(label => re.test(label))
          .map(label => {
            const m = label.match(re);
            return m ? m[0].toLowerCase() : label.toLowerCase();
          })
      )
    );

    if (hits.length > 1) {
      out[slot] = hits;
    }
  }

  return out;
}
