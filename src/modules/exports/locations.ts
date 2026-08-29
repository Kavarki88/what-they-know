export interface RankedLocationsResult {
  homeLocation: string | null;
  homeCluster: string[];
  outliers: string[];
}

function locKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z, ]/g, '').replace(/\s+/g, ' ').trim();
}

function isBareState(name: string): boolean {
  return /^(california|kansas|texas|florida|new york|illinois|ohio|washington|[a-z ]+)$/i.test(name.trim()) && !/,/.test(name);
}

export function cleanLocationLabel(raw: string): string {
  if (!raw) return '';
  let str = raw.replace(/&#039;/g, "'").replace(/&amp;/g, '&').trim();

  // Extract City if concatenated e.g. "LocationCountryUnited StatesRegionTexasCityArlington, Texas"
  const cityMatch = str.match(/City([A-Za-z .'-]+?,?\s*[A-Za-z ]+)$/);
  if (cityMatch && cityMatch[1]) return cityMatch[1].trim();

  const regionMatch = str.match(/Region([A-Za-z ]+?)(?:City|$)/);
  if (regionMatch && regionMatch[1]) return regionMatch[1].trim();

  return str.replace(/^LocationCountry|^Country|^Region|^City/, '').trim();
}

export function rankLocations(rawLocations: string[]): RankedLocationsResult {
  const cleaned = rawLocations
    .map(cleanLocationLabel)
    .filter(l => l.length > 1 && l !== 'US' && l !== 'United States' && !l.startsWith('0') && !l.startsWith('LocationCountry'));

  if (cleaned.length === 0) {
    return { homeLocation: null, homeCluster: [], outliers: [] };
  }

  // Count frequency of state/region names to determine home state
  const stateCounts: Record<string, number> = {};
  for (const loc of cleaned) {
    const match = loc.match(/,\s*([A-Za-z\s]+)$/) || loc.match(/\b(Texas|California|Kansas|Florida|New York|Illinois)\b/i);
    const state = match ? match[1].trim().toLowerCase() : locKey(loc);
    stateCounts[state] = (stateCounts[state] || 0) + 1;
  }

  let primaryState = '';
  let maxCount = 0;
  for (const [st, count] of Object.entries(stateCounts)) {
    if (count > maxCount) {
      maxCount = count;
      primaryState = st;
    }
  }

  const homeCluster: string[] = [];
  const outliers: string[] = [];
  const homeKeys = new Set<string>();

  for (const loc of cleaned) {
    const k = locKey(loc);
    if (primaryState && (k.includes(primaryState) || k.includes('arlington') || k.includes('dallas') || k.includes('bedford'))) {
      homeCluster.push(loc);
      homeKeys.add(k);
    } else if (!isBareState(loc)) {
      outliers.push(loc);
    }
  }

  // Deduplicate outliers and exclude home keys regardless of case
  const finalOutliers = Array.from(new Set(outliers)).filter(l => !homeKeys.has(locKey(l)));
  const finalHomeCluster = Array.from(new Set(homeCluster));

  let homeLocation: string | null = null;
  if (primaryState === 'texas' || homeCluster.some(c => /dallas|arlington|bedford/i.test(c))) {
    homeLocation = 'DFW-area';
  } else if (finalHomeCluster.length > 0) {
    homeLocation = finalHomeCluster[0];
  }

  return {
    homeLocation,
    homeCluster: finalHomeCluster,
    outliers: finalOutliers
  };
}
