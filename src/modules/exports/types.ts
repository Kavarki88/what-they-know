export interface MetaParsedResult {
  source: 'meta';
  offMetaBusinesses: string[];
  advertisersTargeting: string[];
  customAudienceCount: number;
  inferredInterests: string[];
  locationsOfInterest: string[];
}

export interface GoogleLocationPoint {
  lat: number;
  lng: number;
  timestamp: string;
}

export interface GoogleParsedResult {
  source: 'google';
  adTopics: string[];
  adInteractionsCount: number;
  totalLocationPoints: number;
  dateRangeSpan: string;
  sampleCoordinates: GoogleLocationPoint[];
}

export type ExportParseResult = MetaParsedResult | GoogleParsedResult;
