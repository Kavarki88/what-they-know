import { describe, it, expect } from 'vitest';
import { parseMeta, resolveSingleValued } from '../modules/exports/meta';
import { classify } from '../core/classify';

const rel = (v: string) => ({ display: `Relationship status: ${v}`, kind: 'relationship' });

describe('resolveSingleValued — honest single-valued demographics', () => {
  it('returns the single entry unchanged', () => {
    expect(resolveSingleValued([rel('single')])).toEqual(rel('single'));
  });

  it('collapses same-trait variants to the most specific label', () => {
    const r = resolveSingleValued([
      { display: 'Frequent Travelers', kind: 'travel' },
      { display: 'Frequent international travelers', kind: 'travel' }, // adds a token
    ]);
    expect(r!.display).toBe('Frequent international travelers');
  });

  it('SUPPRESSES a genuine contradiction (advertisers disagree)', () => {
    expect(resolveSingleValued([rel('single'), rel('married')])).toBeNull();
    expect(resolveSingleValued([
      { display: 'Household income: top 25%-50% of ZIP codes (US)', kind: 'income' },
      { display: 'Household income: top 10%-25% of ZIP codes (US)', kind: 'income' },
    ])).toBeNull();
  });
});

// Synthetic Instagram-style export. Values live in _a6-p divs; personal data
// (messages/followers) must never feed advertisers.
const files: Record<string, string> = {
  'ads_information/instagram_ads_and_businesses/advertisers_using_your_activity_or_information.html':
    `<div class="_a6-p">Advertisers that have uploaded an audience list matched to your Instagram profile Koddi</div>
     <div class="_a6-p">Lands&#039; End</div>
     <div class="_a6-p">WebMD</div>
     <div class="_a6-p">Washington Post</div>`,
  'ads_information/instagram_ads_and_businesses/other_categories_used_to_reach_you.html':
    `<div class="_a6-p">NameBirthday in October</div>
     <div class="_a6-p">Relationship status: single</div>
     <div class="_a6-p">Frequent Travelers</div>
     <div class="_a6-p">Frequent international travelers</div>
     <div class="_a6-p">Household income: top 25%-50% of ZIP codes (US)</div>
     <div class="_a6-p">Facebook access (browser): Chrome</div>
     <div class="_a6-p">socialmediamanagers</div>
     <div class="_a6-p">explorepage</div>
     <div class="_a6-p">married</div>`,
  // Personal data — must be ignored entirely.
  'your_instagram_activity/messages/inbox/friend_123/message_1.html':
    `<td class="_a6_q">Name</td><td class="_a6_r">Jordan Blake</td>
     <td class="_a6_q">Name</td><td class="_a6_r">Casey Nguyen</td>`,
  'your_instagram_activity/followers_and_following/followers_1.html':
    `<div class="_a6-p">night_owl_42</div><div class="_a6-p">panel_press</div>`,
};

describe('parseMeta — path-scoped routing (cleanup)', () => {
  it('extracts real advertisers from the advertisers file only', async () => {
    const meta = await parseMeta(Object.keys(files), async p => files[p]);
    const adv = meta.advertisers.map(a => a.display);
    expect(adv).toContain("Lands' End");
    expect(adv).toContain('WebMD');
    expect(adv).toContain('Washington Post');
    // the preamble-concatenated first entry is dropped (too long)
    expect(adv.join('|')).not.toContain('uploaded an audience');
  });

  it('never pulls personal names or follower handles into advertisers', async () => {
    const meta = await parseMeta(Object.keys(files), async p => files[p]);
    const adv = meta.advertisers.map(a => a.display).join('|').toLowerCase();
    expect(adv).not.toContain('jordan blake');       // from a message thread
    expect(adv).not.toContain('casey nguyen');
    expect(adv).not.toContain('night_owl_42');       // a follower handle
    expect(adv).not.toContain('panel_press');
  });

  it('produces clean, single-valued demographics — no contradiction, no junk', async () => {
    const meta = await parseMeta(Object.keys(files), async p => files[p]);
    const byKind: Record<string, string[]> = {};
    for (const i of meta.inferences) (byKind[i.kind] ??= []).push(i.display);

    // relationship is single-valued and correct — not both single AND married
    expect(byKind.relationship).toEqual(['Relationship status: single']);
    // travel collapsed to one (the more specific)
    expect(byKind.travel).toEqual(['Frequent international travelers']);
    // the substring-junk is NOT misfiled as age
    expect(byKind.age).toBeUndefined();
    const allLabels = meta.inferences.map(i => i.display.toLowerCase()).join('|');
    expect(allLabels).not.toContain('socialmediamanagers');
    expect(allLabels).not.toContain('explorepage');
    // device rows excluded
    expect(allLabels).not.toContain('facebook access');
  });

  it('suppresses a contested single-valued kind end-to-end (no asserted contradiction)', async () => {
    const contested: Record<string, string> = {
      'ads_information/instagram_ads_and_businesses/other_categories_used_to_reach_you.html':
        `<div class="_a6-p">Relationship status: single</div>
         <div class="_a6-p">Relationship status: married</div>
         <div class="_a6-p">Education level: Associate or Bachelors Degree</div>`,
    };
    const meta = await parseMeta(Object.keys(contested), async p => contested[p]);
    const byKind: Record<string, string[]> = {};
    for (const i of meta.inferences) (byKind[i.kind] ??= []).push(i.display);
    // advertisers disagree on relationship → we assert neither
    expect(byKind.relationship).toBeUndefined();
    // the uncontested demographic still comes through
    expect(byKind.education).toEqual(['Education level: Associate or Bachelors Degree']);
  });
});

describe('classify — substring false positives are fixed', () => {
  it('does not classify words merely containing "age" as age demographics', () => {
    for (const w of ['explorepage', 'socialmediamanagers', 'marketing agency', 'message board']) {
      expect(classify(w).kind, w).not.toBe('age');
    }
    expect(classify('Age: 25-34').kind).toBe('age');
  });

  it('does not classify "apparent"/"industry" as family/employment', () => {
    expect(classify('apparent motion').kind).not.toBe('family');
    expect(classify('gaming industry news').kind).not.toBe('employment');
    expect(classify('parenting tips').kind).toBe('family');
  });

  it('bare "married"/"single" are not relationship demographics (they are hashtags)', () => {
    expect(classify('married').kind).not.toBe('relationship');
    expect(classify('single').kind).not.toBe('relationship');
    expect(classify('Relationship status: single').kind).toBe('relationship');
  });
});
