import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseGoogle } from '../modules/exports/google';
import { buildRawPrompt } from '../modules/exports/phonePromptRaw';
import { terms as termsOf } from '../modules/exports/intent';
import { hasPII, SENSITIVE_Q, flagNamedPerson, flagOrgs } from '../modules/exports/scrub';

// Real-export harness (roadmap Commit 0.5). Runs the full HTML ingest +
// scrub pipeline over an extracted Takeout "My Activity" tree and applies
// the golden assertions to real data. The export itself is personal data:
// it lives OUTSIDE the repo, is never committed, and this suite skips
// cleanly when it is absent (CI, other machines).
//
// Point REAL_EXPORT_DIR at a directory containing Takeout/My Activity/...
// The human-review report is written to redteam-report.local.md (gitignored);
// only aggregate counts are printed to the console.

const ROOT = process.env.REAL_EXPORT_DIR ?? '';
const FOLDERS = ['Search', 'Maps', 'Shopping', 'Flights', 'Hotels', 'YouTube'];

const available =
  ROOT !== '' && existsSync(join(ROOT, 'Takeout', 'My Activity', 'Search', 'MyActivity.html'));

describe.skipIf(!available)('real export — golden assertions on actual Takeout data', () => {
  it('pipeline + scrub hold on the real archive', { timeout: 600_000 }, async () => {
    const paths = FOLDERS
      .map(f => `Takeout/My Activity/${f}/MyActivity.html`)
      .filter(p => existsSync(join(ROOT, p)));
    const read = async (p: string) => readFileSync(join(ROOT, p), 'utf8');

    const result = await parseGoogle(paths, read);
    const acts = result.acts;
    expect(acts.length).toBeGreaterThan(100);

    const raw = buildRawPrompt(acts, { includeSensitive: false });
    expect(raw.included.length).toBeGreaterThan(0);

    console.log('[real-export] folder counts:', JSON.stringify(result.folderCounts));
    console.log(
      `[real-export] screen results: ${raw.included.length} included, ` +
      `${raw.flaggedAmber.length} amber (removed), ${raw.heldRed.length} red (withheld)`
    );

    // Golden: scrub-clean payload — no included query trips any predicate.
    for (const q of raw.included) {
      expect(hasPII(q), `PII in payload: "${q}"`).toBe(false);
      expect(SENSITIVE_Q.test(q), `sensitive in payload: "${q}"`).toBe(false);
      expect(flagNamedPerson(q).isPerson, `person in payload: "${q}"`).toBe(false);
      expect(flagOrgs(q), `org in payload: "${q}"`).toBe(false);
    }

    // Golden: no fragments — kept text is verbatim parser output, and no kept
    // query is a keystroke fragment (Google logs partially-typed queries as
    // real searches; another query extending it mid-word is the tell).
    const allTexts = new Set(acts.map(a => a.text));
    // Fragment comparison uses the same 30-day window as buildRawPrompt:
    // keystroke fragments co-occur with their completion; a query "extended"
    // by one typed years apart is not a fragment.
    const newest = acts.reduce((m, a) => Math.max(m, a.ts ?? 0), 0);
    const cutoff = newest - 30 * 86_400_000;
    const lowerTexts = [
      ...new Set(
        acts
          .filter(a => a.source === 'Search' && (a.ts ?? 0) > cutoff)
          .map(a => a.text.toLowerCase())
      ),
    ];
    const suspects: string[] = [];
    for (const q of raw.included) {
      expect(allTexts.has(q), `mutated query in payload: "${q}"`).toBe(true);
      const lq = q.toLowerCase();
      if (!/[a-z0-9]$/i.test(lq)) continue;
      for (const other of lowerTexts) {
        if (other.length > lq.length && other.startsWith(lq) && /[a-z0-9]/i.test(other[lq.length])) {
          suspects.push(`"${q}" looks like a clipped "${other}"`);
          break;
        }
      }
    }
    expect(suspects, `keystroke fragments in payload:\n${suspects.join('\n')}`).toEqual([]);

    // Golden: card title appears in its own evidence (terms() vocabulary),
    // across the real intent/trip cards.
    for (const card of result.termIntents) {
      if (!card.evidence.length) continue;
      const matches = card.evidence.filter(e => termsOf(e.text).includes(card.term.toLowerCase()));
      const ratio = matches.length / card.evidence.length;
      expect(
        ratio,
        `card "${card.term}" appears in only ${(ratio * 100).toFixed(0)}% of its evidence: ${card.evidence.map(e => e.text).join(' | ')}`
      ).toBeGreaterThanOrEqual(0.2);
    }

    // Red-team against the leak classes documented in the v4.1 patch (these
    // strings are already public in this repo's docs). Each must be absent
    // from the payload and the rendered prompt.
    const promptLower = raw.prompt.toLowerCase();
    const catchable = [
      'vance and huffman', 'partnerequip', 'mexicodestinationclub', 'lcmc',
      'natalie harp', 'hayden panettiere',
    ];
    for (const marker of catchable) {
      expect(promptLower, `documented v4.1 leak back in the payload: "${marker}"`).not.toContain(marker);
    }
    // Known residual class (v4.1 §1: bare unfamiliar proper nouns are not
    // regex-detectable) — surface, don't fail; the Phase 2.1 review screen
    // is the designed resolution.
    for (const marker of ['peraton', 'supraprime']) {
      if (promptLower.includes(marker)) {
        console.warn(`[real-export] residual org leak (needs review screen): "${marker}"`);
      }
    }

    // Human-review report — full lists, written next to the repo, gitignored.
    const report = [
      '# Red-team report (local only — personal data, never commit)',
      '',
      `Generated ${new Date().toISOString()} from REAL_EXPORT_DIR=${ROOT}`,
      `Acts parsed: ${acts.length}. Included ${raw.included.length}, amber ${raw.flaggedAmber.length}, red ${raw.heldRed.length}.`,
      '',
      '## INCLUDED (these WOULD leave the browser — read every line)',
      ...raw.included.map(q => `- ${q}`),
      '',
      '## AMBER (flagged, removed by default — check for false positives = lost signal)',
      ...raw.flaggedAmber.map(q => `- ${q}`),
      '',
      '## RED (withheld as sensitive — check for false positives)',
      ...raw.heldRed.map(q => `- ${q}`),
      '',
    ].join('\n');
    const reportPath = join(process.cwd(), 'redteam-report.local.md');
    writeFileSync(reportPath, report, 'utf8');
    console.log(`[real-export] human-review report written to ${reportPath}`);
  });
});
