const PII = {
  email:    /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi,
  address:  /\b\d{1,6}\s+([a-z]+\s){1,3}(st|street|ave|avenue|rd|road|dr|drive|ln|lane|way|blvd|ct|court)\b/gi,
  tracking: /\b1Z[0-9A-Z]{16}\b/g,
  longnum:  /\b\d{11,22}\b/g,
  phone:    /\b\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g,
};

export function scanPII(acts: { text: string }[]) {
  const found: Record<string, Set<string>> = {
    email: new Set(),
    address: new Set(),
    tracking: new Set(),
    longnum: new Set(),
    phone: new Set()
  };

  for (let i = 0; i < acts.length; i++) {
    const txt = acts[i].text;
    if (!txt) continue;
    for (const [type, re] of Object.entries(PII)) {
      re.lastIndex = 0;
      const matches = [...txt.matchAll(re)];
      for (let j = 0; j < matches.length; j++) {
        found[type].add(matches[j][0]);
      }
    }
  }

  return Object.fromEntries(Object.entries(found).map(([k, v]) => [k, Array.from(v)]));
}
