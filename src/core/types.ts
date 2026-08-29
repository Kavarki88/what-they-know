export type Bucket = 'inference' | 'enumeration' | 'device';
export type Source = 'meta' | 'google' | 'unknown';

export interface Entity {
  key: string;        // canonical dedupe key
  display: string;    // prettiest human label
  forms: string[];    // all surface forms merged into this entity
  kind?: string;      // e.g. 'income','education','relationship','travel','topic'
}
