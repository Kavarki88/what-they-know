import { describe, it, expect } from 'vitest';
import { analyzeMboxContent, MboxStreamAnalyzer } from '../modules/inbox/mbox';

// Synthetic Gmail-style mbox. All addresses/domains invented.
// btoa('jane.doe@example.com') === 'amFuZS5kb2VAZXhhbXBsZS5jb20='
const MBOX = [
  'From 1234567890@xxx Mon Aug 17 10:00:00 2026',
  'Delivered-To: jane.doe@example.com',
  'DKIM-Signature: v=1; a=rsa-sha256; d=mailchimp.net; s=k1;',
  '\tbh=abc123; b=zzz',
  'Subject: Big Summer Sale',
  '',
  '<html><body>',
  '<img src="https://track.mailchimp.net/open.php?id=42" width="1" height="1">',
  '<a href="https://click.mailchimp.net/c/?u=amFuZS5kb2VAZXhhbXBsZS5jb20=&c=99">Shop now</a>',
  '<a href="https://shop.example-store.com/deals">Plain link</a>',
  '</body></html>',
  '',
  'From 1234567891@xxx Tue Aug 18 11:00:00 2026',
  'DKIM-Signature: v=1; a=rsa-sha256; d=sendgrid.net; s=s1; bh=def; b=yyy',
  'Subject: Your receipt',
  '',
  '<html><body>',
  '<p>>From our team, thanks for your order!</p>',
  '<img src="https://o.sendgrid.net/px.gif" style="display:none">',
  '<a href="https://links.sendgrid.net/ls/click?upn=token123456">Track package</a>',
  '</body></html>',
  '',
  'From 1234567892@xxx Wed Aug 19 12:00:00 2026',
  'DKIM-Signature: v=1; a=rsa-sha256; d=sendgrid.net; s=s1; bh=ghi; b=xxx',
  'Subject: plain text, no tracking',
  '',
  'Just a normal human email with no HTML at all.',
  '',
].join('\n');

describe('Module 3 — Inbox X-Ray mbox analysis', () => {
  const report = analyzeMboxContent(MBOX);

  it('splits messages on From-lines without breaking on quoted >From bodies', () => {
    expect(report.totalMessagesProcessed).toBe(3);
  });

  it('ranks DKIM service providers by volume', () => {
    expect(report.dkimVendorsRanked).toEqual([
      ['sendgrid.net', 2],
      ['mailchimp.net', 1],
    ]);
  });

  it('counts 1x1 and display:none tracking pixels', () => {
    expect(report.totalTrackingPixels).toBe(2);
  });

  it('counts click-tracking links', () => {
    expect(report.totalClickTrackingLinks).toBe(3);
  });

  it('decodes a base64-embedded email address out of a tracking link', () => {
    expect(report.decodedEmailLinks).toHaveLength(1);
    expect(report.decodedEmailLinks[0].foundEmail).toBe('jane.doe@example.com');
    expect(report.decodedEmailLinks[0].url).toContain('click.mailchimp.net');
  });

  it('rejects base64 that decodes to an email followed by binary garbage (real-mbox false positive)', async () => {
    const { scanMessageBody } = await import('../modules/inbox/headers');
    // "jane@gmail.com" + non-printable/control bytes — a real segment shape
    // that the old permissive regex accepted as a decoded email.
    const b64 = Buffer.from('jane@gmail.com\x00\x13\xc8\x9f', 'binary').toString('base64');
    const clean = Buffer.from('bob@example.com', 'binary').toString('base64');
    const body = `<a href="https://t.example.com/c?u=${b64}">x</a><a href="https://t.example.com/c?u=${clean}">y</a>`;
    const r = scanMessageBody(body);
    const emails = r.decodedEmailLinks.map(d => d.foundEmail);
    expect(emails).toContain('bob@example.com');
    expect(emails).not.toContain('jane@gmail.com');       // whole decoded string had binary tail
    expect(emails.every(e => /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(e))).toBe(true);
  });

  it('handles an empty/garbage file without throwing', () => {
    expect(analyzeMboxContent('').totalMessagesProcessed).toBe(0);
    expect(analyzeMboxContent('not an mbox at all\njust text\n').totalMessagesProcessed).toBe(1);
  });
});

describe('streaming analysis — bounded memory for multi-GB mbox files', () => {
  const oneShot = analyzeMboxContent(MBOX);

  it.each([7, 50, 1024])('chunked feeding (%i-char chunks) matches one-shot analysis', chunkSize => {
    const analyzer = new MboxStreamAnalyzer(500);
    for (let i = 0; i < MBOX.length; i += chunkSize) {
      analyzer.push(MBOX.slice(i, i + chunkSize));
    }
    expect(analyzer.finish()).toEqual(oneShot);
  });

  it('stops early at the message cap so the rest of a huge file is never read', () => {
    const analyzer = new MboxStreamAnalyzer(2);
    let accepted = true;
    let fedChunks = 0;
    for (let i = 0; i < MBOX.length && accepted; i += 64) {
      accepted = analyzer.push(MBOX.slice(i, i + 64));
      fedChunks++;
    }
    expect(accepted).toBe(false);
    expect(fedChunks * 64).toBeLessThan(MBOX.length);
    expect(analyzer.finish().totalMessagesProcessed).toBe(2);
  });
});
