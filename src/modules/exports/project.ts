export interface Projection {
  next: string;
  ads: string;
}

const PROJECTION: Record<string, Projection> = {
  'maui':                        { next: 'book flights and finalize a hotel in Wailea/Lahaina', ads: 'Hawaii activities, travel insurance, rental cars, resort upgrades' },
  'lucid':                       { next: 'test-drive or price a Lucid EV',                     ads: 'EV financing, home charger installation, competitor EV offers' },
  'lucid gravity':               { next: 'reserve or configuration test a Lucid SUV',          ads: 'EV financing, luxury SUV leases, home charger installation' },
  'gulf shores':                 { next: 'book a beach rental or condo',                        ads: 'vacation rentals, beach gear, travel insurance' },
  'palworld':                    { next: 'build a dedicated server or pal farm',                ads: 'gaming servers, Palworld merch, Steam deals, PC gaming gear' },
  'home renovation / new build': { next: 'hire a contractor or buy building materials',        ads: 'home-improvement stores, contractor leads, fixture financing' },
  'frequent traveler':           { next: 'book upcoming flights or hotel stays',               ads: 'airline credit cards, travel insurance, luggage, hotel upgrades' },
  'car shopping':                { next: 'visit a dealership or negotiate a lease',            ads: 'auto financing, car insurance, trade-in valuations' },
  'gaming research':             { next: 'buy new gaming gear or game expansions',             ads: 'Steam sales, gaming peripherals, discord nitro, PC hardware' },
  'a home project':              { next: 'purchase building materials or hire specialists',    ads: "Home improvement deals, contractor leads, tool sales" },
};

export function project(label: string): Projection {
  const lower = label.toLowerCase();
  for (const [k, v] of Object.entries(PROJECTION)) {
    if (lower.includes(k) || k.includes(lower)) return v;
  }
  return {
    next: `act on your ${label.toLowerCase()} research`,
    ads: `${label.toLowerCase()}-related products and retargeted offers`
  };
}
