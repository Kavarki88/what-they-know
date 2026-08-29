import { describe, it, expect } from 'vitest';
import { detectSource } from '../core/source';
import { parseGoogle } from '../modules/exports/google';

// Roadmap 3.2/3.3: extractors must recognize both Takeout formats, and
// degrade gracefully ("not in this export") instead of throwing on drift.

describe('detectSource — archive recognition', () => {
  it('recognizes Google Takeout paths', () => {
    expect(detectSource(['Takeout/My Activity/Search/MyActivity.html'])).toBe('google');
    expect(detectSource(['Takeout/Location History/Records.json'])).toBe('google');
  });

  it('recognizes Meta export paths', () => {
    expect(detectSource(['ads_information/advertisers_using_your_activity.json'])).toBe('meta');
    expect(detectSource(['your_instagram_activity/likes/liked_posts.json'])).toBe('meta');
  });

  it('rejects unrelated archives as unknown', () => {
    expect(detectSource(['photos/IMG_0001.jpg', 'docs/report.pdf'])).toBe('unknown');
    expect(detectSource([])).toBe('unknown');
  });
});

describe('parseGoogle — format drift resilience', () => {
  it('parses JSON-format My Activity (the other Takeout export format)', async () => {
    const records = [
      { title: 'Searched for sea level rise projections', time: '2026-08-19T12:00:00Z', products: ['Search'] },
      { title: 'Searched for maui snorkeling spots', time: '2026-08-18T09:30:00Z', products: ['Search'] },
      { title: 'Watched some video', time: '2026-08-17T20:00:00Z', products: ['YouTube'] },
    ];
    const r = await parseGoogle(
      ['Takeout/My Activity/Search/MyActivity.json'],
      async () => JSON.stringify(records)
    );
    expect(r.acts).toHaveLength(3);
    expect(r.acts[0].verb).toBe('Searched for');
    expect(r.acts[0].text).toBe('sea level rise projections');
    expect(r.searchQueries).toContain('sea level rise projections');
  });

  it('handles an activity-less path list without throwing', async () => {
    const r = await parseGoogle([], async () => '');
    expect(r.acts).toEqual([]);
    expect(r.locationState).toBe('absent');
    expect(r.searchQueries).toEqual([]);
  });

  it('handles HTML with no recognizable activity cells', async () => {
    const r = await parseGoogle(
      ['Takeout/My Activity/Search/MyActivity.html'],
      async () => '<html><body><h1>Nothing here</h1></body></html>'
    );
    expect(r.acts).toEqual([]);
  });

  it('handles malformed JSON without throwing', async () => {
    const r = await parseGoogle(
      ['Takeout/My Activity/Search/MyActivity.json'],
      async () => '{not valid json'
    );
    expect(r.acts).toEqual([]);
  });

  it('reports progress through the parse stages', async () => {
    const labels: string[] = [];
    await parseGoogle(
      ['Takeout/My Activity/Search/MyActivity.json'],
      async () => '[]',
      undefined,
      undefined,
      label => labels.push(label)
    );
    expect(labels.some(l => /Parsing Search activity \(1\/1\)/.test(l))).toBe(true);
    expect(labels.some(l => /inference/i.test(l))).toBe(true);
  });
});
