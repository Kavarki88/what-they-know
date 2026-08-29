export type Verdict = 'accurate' | 'wrong' | 'unsure';

// Volatile in-memory store — never persisted or transmitted anywhere
const verdictsMap = new Map<string, Verdict>();

export function setVerdict(label: string, verdict: Verdict) {
  verdictsMap.set(label, verdict);
}

export function getVerdict(label: string): Verdict | undefined {
  return verdictsMap.get(label);
}

export function getWrongVerdicts(): string[] {
  return [...verdictsMap.entries()]
    .filter(([, v]) => v === 'wrong')
    .map(([label]) => label);
}

export function clearVerdicts() {
  verdictsMap.clear();
}
