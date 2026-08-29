import { scanMessageBody, matchOne } from './headers';
import { InboxAnalysisReport } from './types';

const FROM_BOUNDARY = /\r?\n(?=From [^\r\n]+)/;

// Incremental mbox analyzer with bounded memory: feed the file in chunks,
// stop as soon as maxMessages complete messages have been analyzed. Never
// hold more than the current chunk + one partial message in memory — a 25GB
// Gmail mbox must not be loaded as a single string (V8 caps strings around
// ~1GB, and only the first maxMessages matter anyway).
export class MboxStreamAnalyzer {
  private carry = '';
  private processed = 0;
  private dkimCounts: Record<string, number> = {};
  private totalTrackingPixels = 0;
  private totalClickTrackingLinks = 0;
  private decodedEmailLinks: InboxAnalysisReport['decodedEmailLinks'] = [];

  constructor(private maxMessages = 500) {}

  /** Feed the next chunk. Returns false once maxMessages is reached (caller should stop reading). */
  push(chunk: string): boolean {
    this.carry += chunk;
    const parts = this.carry.split(FROM_BOUNDARY);
    // The last part may be an incomplete message — keep it as carry.
    this.carry = parts.pop() ?? '';
    for (const raw of parts) {
      if (!this.analyzeOne(raw)) return false;
    }
    return true;
  }

  /** Process the trailing partial message and return the report. */
  finish(): InboxAnalysisReport {
    if (this.carry.trim().length > 0 && this.processed < this.maxMessages) {
      this.analyzeOne(this.carry);
    }
    this.carry = '';
    return {
      totalMessagesProcessed: this.processed,
      dkimVendorsRanked: Object.entries(this.dkimCounts).sort((a, b) => b[1] - a[1]),
      totalTrackingPixels: this.totalTrackingPixels,
      totalClickTrackingLinks: this.totalClickTrackingLinks,
      decodedEmailLinks: this.decodedEmailLinks,
    };
  }

  private analyzeOne(raw: string): boolean {
    if (raw.trim().length === 0) return true;
    if (this.processed >= this.maxMessages) return false;
    this.processed++;

    const splitIndex = raw.search(/\r?\n\r?\n/);
    const headerBlock = splitIndex > -1 ? raw.slice(0, splitIndex) : raw;
    const body = splitIndex > -1 ? raw.slice(splitIndex) : '';

    // RFC822 unfolding
    const unfolded = headerBlock.replace(/\r?\n[ \t]+/g, ' ');
    const headers: Record<string, string> = {};
    for (const line of unfolded.split(/\r?\n/)) {
      const col = line.indexOf(':');
      if (col < 0) continue;
      const k = line.slice(0, col).toLowerCase();
      const v = line.slice(col + 1).trim();
      headers[k] = headers[k] ? headers[k] + ' ' + v : v;
    }

    const dkim = matchOne(headers['dkim-signature'], /(?:^|;)\s*d=([^;]+)/i);
    if (dkim) {
      this.dkimCounts[dkim] = (this.dkimCounts[dkim] || 0) + 1;
    }

    const { pixelCount, linkCount, decodedEmailLinks: foundDecoded } = scanMessageBody(body);
    this.totalTrackingPixels += pixelCount;
    this.totalClickTrackingLinks += linkCount;
    if (foundDecoded.length > 0) {
      this.decodedEmailLinks.push(...foundDecoded);
    }

    return this.processed < this.maxMessages;
  }
}

export function analyzeMboxContent(text: string, maxMessages = 500): InboxAnalysisReport {
  const analyzer = new MboxStreamAnalyzer(maxMessages);
  analyzer.push(text);
  return analyzer.finish();
}
