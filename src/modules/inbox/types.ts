export interface DecodedEmailMatch {
  url: string;
  foundEmail: string;
}

export interface InboxAnalysisReport {
  totalMessagesProcessed: number;
  dkimVendorsRanked: [string, number][];
  totalTrackingPixels: number;
  totalClickTrackingLinks: number;
  decodedEmailLinks: DecodedEmailMatch[];
}
