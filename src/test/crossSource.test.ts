import { describe, it, expect } from 'vitest';
import { buildAnalysisPayload } from '../modules/exports/analysisPayload';
import type { InboxAnalysisReport } from '../modules/inbox/types';
import { CLEAN_ACTS } from './fixtures';

const META_INF = [
  { label: 'college-educated' },
  { label: 'household income top 25%-50%' },
  { label: 'frequent international traveler' },
  { label: 'currently single' },
  { label: 'evangelical christian' },      // sensitive (religion) — must be dropped
  { label: 'democratic voter' },           // sensitive (political) — must be dropped
];

const ADVERTISERS = [
  'Nike', 'Chipotle', 'Peloton', 'Pop-Tarts',
  'Jordan Blake',                       // a person's name (the user!) — drop (identity)
  'BetHelp Rehab Clinic',           // sensitive (rehab/clinic) — drop
  'Grace Baptist Church',           // sensitive (religion) — drop
  'contact@spam.com',               // PII — drop
];

const INBOX: InboxAnalysisReport = {
  totalMessagesProcessed: 500,
  dkimVendorsRanked: [
    ['klaviyomail.com', 27],
    ['instacart.com', 11],
    ['fedex.com', 8],
    ['plannedparenthood.org', 4],   // sensitive → drop
  ],
  totalTrackingPixels: 332,
  totalClickTrackingLinks: 2359,
  decodedEmailLinks: [{ url: 'https://x/y', foundEmail: 'me@gmail.com' }],
};

const cross = { includeCrossSource: true, metaInferences: META_INF, advertisers: ADVERTISERS, inbox: INBOX };

describe('cross-source payload — opt-in gating', () => {
  it('omits metaProfile and inboxSignals by default', () => {
    const p = buildAnalysisPayload(CLEAN_ACTS, []);
    expect(p.metaProfile).toBeUndefined();
    expect(p.inboxSignals).toBeUndefined();
  });

  it('includes them only when includeCrossSource is true', () => {
    const p = buildAnalysisPayload(CLEAN_ACTS, [], [], [], false, cross);
    expect(p.metaProfile).toBeDefined();
    expect(p.inboxSignals).toBeDefined();
  });
});

describe('cross-source payload — the scrub applies to cross-source data too', () => {
  const p = buildAnalysisPayload(CLEAN_ACTS, [], [], [], false, cross);

  it('drops sensitive demographics (religion, political)', () => {
    expect(p.metaProfile!.demographics).toContain('college-educated');
    expect(p.metaProfile!.demographics.join('|').toLowerCase()).not.toContain('evangelical');
    expect(p.metaProfile!.demographics.join('|').toLowerCase()).not.toContain('democratic');
  });

  it('keeps benign brands, drops sensitive/PII/person ones, preserves the true count', () => {
    expect(p.metaProfile!.topAdvertisers).toContain('Nike');
    expect(p.metaProfile!.topAdvertisers).toContain('Pop-Tarts');
    const joined = p.metaProfile!.topAdvertisers.join('|').toLowerCase();
    expect(joined).not.toContain('jordan blake');   // a person's name (identity) — must not leave
    expect(joined).not.toContain('rehab');
    expect(joined).not.toContain('church');
    expect(joined).not.toContain('@');
    expect(p.metaProfile!.advertiserCount).toBe(ADVERTISERS.length); // count reflects all, not just the sample
  });

  it('keeps benign ESP senders, drops sensitive domains', () => {
    expect(p.inboxSignals!.topSenders).toContain('klaviyomail.com');
    expect(p.inboxSignals!.topSenders).toContain('instacart.com');
    expect(p.inboxSignals!.topSenders.join('|')).not.toContain('plannedparenthood');
  });

  it('NEVER includes decoded recipient emails (the user\'s own PII)', () => {
    const blob = JSON.stringify(p);
    expect(blob).not.toContain('me@gmail.com');
    expect(blob.toLowerCase()).not.toContain('decodedemail');
    // aggregate tracking stats are fine
    expect(p.inboxSignals!.trackingPixels).toBe(332);
    expect(p.inboxSignals!.clickTrackers).toBe(2359);
  });
});
