import { DecodedEmailMatch } from './types';

// Real email charset only, anchored — rejects binary/control-char tails that a
// base64 tracking segment can decode into.
const STRICT_EMAIL = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,24}$/;

export function matchOne(headerValue: string | undefined, regex: RegExp): string | null {
  if (!headerValue) return null;
  const match = headerValue.match(regex);
  return match ? match[1].trim() : null;
}

export function scanMessageBody(body: string) {
  // Count 1x1 tracking pixels
  const imgTags = body.match(/<img[^>]+>/gi) || [];
  let pixelCount = 0;
  for (const tag of imgTags) {
    if (/(?:width|height)=["']?[01]\b/i.test(tag) || /display:\s*none/i.test(tag)) {
      pixelCount++;
    }
  }

  // Extract hyperlinks and scan for base64 encoded email addresses
  const linkMatches = [...body.matchAll(/href=["']([^"']+)["']/gi)];
  const links = linkMatches.map(m => m[1]);
  const decodedEmailLinks: DecodedEmailMatch[] = [];

  for (const url of links) {
    const segments = url.split(/[/?=&._\-#]/);
    for (const seg of segments) {
      if (seg.length < 12 || seg.length > 120) continue;
      try {
        const decoded = atob(seg.replace(/-/g, '+').replace(/_/g, '/'));
        // Strict, anchored email — the local and domain parts use real email
        // charsets only. Without this, a base64 segment that decodes to
        // "user@gmail.com" + trailing binary passes ([^\s@]+ eats the binary),
        // producing garbled false positives (found on a real 26GB mbox: the
        // decoded-leak count was inflated ~5x by binary-tailed noise).
        if (STRICT_EMAIL.test(decoded)) {
          decodedEmailLinks.push({ url, foundEmail: decoded });
          break;
        }
      } catch {}
    }
  }

  return { pixelCount, linkCount: links.length, decodedEmailLinks };
}
