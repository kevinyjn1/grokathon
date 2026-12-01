export type PlaceHit = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  /** Catalog destination when this place is one of the three hackathon drop-offs. */
  catalog: "Duderstadt" | "Bursley" | "Michigan Union" | null;
  /** True when a car can be on this coordinate. False for quads and lawns. */
  drivable: boolean;
};

type Alias = PlaceHit & { test: RegExp };

// Curbs and public streets. Campus quads are labeled on the nearest road, not inside the lawn.
const ALIASES: Alias[] = [
  { id: "ross", name: "Ross School of Business", lat: 42.2709, lng: -83.7382, catalog: null, drivable: true, test: /\bross\b/i },
  { id: "big-house", name: "Michigan Stadium", lat: 42.2658, lng: -83.7487, catalog: null, drivable: true, test: /\bbig house\b|\bmichigan stadium\b|\bthe stadium\b/i },
  { id: "kerrytown", name: "Kerrytown", lat: 42.2853, lng: -83.7468, catalog: null, drivable: true, test: /\bkerrytown\b/i },
  { id: "duderstadt", name: "Duderstadt Center", lat: 42.2912, lng: -83.7158, catalog: "Duderstadt", drivable: true, test: /\bduderstadt\b|\bdude\b|\bnorth campus\b|\bpierpont\b/i },
  { id: "bursley", name: "Bursley Hall", lat: 42.2946, lng: -83.7206, catalog: "Bursley", drivable: true, test: /\bbursley\b|\bbaits\b/i },
  { id: "union", name: "Michigan Union", lat: 42.2752, lng: -83.7415, catalog: "Michigan Union", drivable: true, test: /\bmichigan union\b|\bthe union\b/i },
  { id: "diag", name: "State Street at the Diag", lat: 42.2766, lng: -83.7404, catalog: null, drivable: true, test: /\bdiag\b/i },
  { id: "law-quad", name: "South University at the Law Quad", lat: 42.2736, lng: -83.7406, catalog: null, drivable: true, test: /\blaw quad\b|\blaw school\b/i },
  { id: "hill", name: "Hill Auditorium", lat: 42.2794, lng: -83.7398, catalog: null, drivable: true, test: /\bhill auditorium\b|\bhill aud\b/i },
  { id: "rackham", name: "Rackham", lat: 42.2776, lng: -83.7382, catalog: null, drivable: true, test: /\brackham\b/i },
  { id: "hatcher", name: "Hatcher Library", lat: 42.2764, lng: -83.7372, catalog: null, drivable: false, test: /\bhatcher\b/i },
  { id: "shapiro", name: "Shapiro Library", lat: 42.2756, lng: -83.7373, catalog: null, drivable: true, test: /\bshapiro\b|\bugli\b/i },
  { id: "angell", name: "Angell Hall", lat: 42.2766, lng: -83.7394, catalog: null, drivable: false, test: /\bangell\b/i },
  { id: "umma", name: "UMMA", lat: 42.2754, lng: -83.7396, catalog: null, drivable: true, test: /\bumma\b|\bart museum\b/i },
  { id: "theater", name: "Michigan Theater", lat: 42.2796, lng: -83.7417, catalog: null, drivable: true, test: /\bmichigan theater\b|\bmichigan theatre\b/i },
  { id: "zingermans", name: "Zingerman's Deli", lat: 42.2847, lng: -83.7481, catalog: null, drivable: true, test: /\bzingerman/i },
  { id: "library", name: "Ann Arbor District Library", lat: 42.2794, lng: -83.7466, catalog: null, drivable: true, test: /\bpublic library\b|\bdistrict library\b|\baadl\b/i },
  { id: "arcade", name: "Nickels Arcade", lat: 42.277, lng: -83.7414, catalog: null, drivable: false, test: /\bnickels arcade\b/i },
  { id: "ccrb", name: "CCRB", lat: 42.2688, lng: -83.7468, catalog: null, drivable: true, test: /\bccrb\b|\brecreational sports\b/i },
  { id: "crisler", name: "Crisler Center", lat: 42.2651, lng: -83.7484, catalog: null, drivable: true, test: /\bcrisler\b/i },
  { id: "mojo", name: "Mosher-Jordan", lat: 42.2804, lng: -83.7292, catalog: null, drivable: true, test: /\bmosher|\bmojo\b/i },
  { id: "east-quad", name: "East Quad", lat: 42.2732, lng: -83.7352, catalog: null, drivable: true, test: /\beast quad\b/i },
  { id: "west-quad", name: "West Quad", lat: 42.274, lng: -83.7425, catalog: null, drivable: true, test: /\bwest quad\b/i },
  { id: "south-quad", name: "South Quad", lat: 42.273, lng: -83.7435, catalog: null, drivable: true, test: /\bsouth quad\b/i },
  { id: "markley", name: "Markley Hall", lat: 42.2808, lng: -83.7288, catalog: null, drivable: true, test: /\bmarkley\b/i },
  { id: "couzens", name: "Couzens Hall", lat: 42.2812, lng: -83.7308, catalog: null, drivable: true, test: /\bcouzens\b/i },
  { id: "market", name: "Ann Arbor Farmers Market", lat: 42.2857, lng: -83.7465, catalog: null, drivable: true, test: /\bfarmers market\b/i },
  { id: "ark", name: "The Ark", lat: 42.2798, lng: -83.7488, catalog: null, drivable: true, test: /\bthe ark\b/i },
  { id: "league", name: "Michigan League", lat: 42.279, lng: -83.7384, catalog: null, drivable: true, test: /\bmichigan league\b/i },
  { id: "state", name: "State Street", lat: 42.2748, lng: -83.7412, catalog: null, drivable: true, test: /\bstate street\b/i },
  { id: "main", name: "South Main Street", lat: 42.2784, lng: -83.7486, catalog: null, drivable: true, test: /\bsouth main\b|\bmain street\b/i },
  { id: "central", name: "Central Campus", lat: 42.2768, lng: -83.7398, catalog: null, drivable: true, test: /\bcentral campus\b/i },
];

export const CENTRAL_CAMPUS: PlaceHit = {
  id: "central",
  name: "Central Campus",
  lat: 42.2768,
  lng: -83.7398,
  catalog: null,
  drivable: true,
};

/** Longest matching alias wins, so "Michigan Union" beats a stray shorter token. */
export function resolveAlias(text: string): PlaceHit | null {
  let found: { place: PlaceHit; length: number } | null = null;
  for (const alias of ALIASES) {
    const match = alias.test.exec(text);
    if (!match || match.index == null) continue;
    const length = match[0].length;
    if (!found || length > found.length || (length === found.length && match.index >= 0 && length > found.length)) {
      found = {
        place: {
          id: alias.id,
          name: alias.name,
          lat: alias.lat,
          lng: alias.lng,
          catalog: alias.catalog,
          drivable: alias.drivable,
        },
        length,
      };
    }
  }
  return found?.place ?? null;
}

export function mapsServerKey() {
  return process.env.GOOGLE_MAPS_SERVER_KEY?.trim() || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() || "";
}

type PlacesResponse = {
  places?: {
    id?: string;
    displayName?: { text?: string };
    location?: { latitude?: number; longitude?: number };
    photos?: { name?: string }[];
  }[];
};

export async function searchPlaces(query: string): Promise<(PlaceHit & { photoName?: string }) | null> {
  const key = mapsServerKey();
  const text = query.trim();
  if (!key || text.length < 2 || process.env.LONG_WAY_SKIP_REMOTE === "1") return null;
  try {
    const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "places.id,places.displayName,places.location,places.photos",
      },
      body: JSON.stringify({
        textQuery: text,
        maxResultCount: 3,
        locationBias: {
          circle: { center: { latitude: 42.2808, longitude: -83.743 }, radius: 20000 },
        },
      }),
      signal: AbortSignal.timeout(1500),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as PlacesResponse;
    const place = body.places?.find((item) => item.location?.latitude != null && item.location.longitude != null);
    if (!place?.location?.latitude || place.location.longitude == null || !place.displayName?.text) return null;
    return {
      id: place.id || "places",
      name: place.displayName.text,
      lat: place.location.latitude,
      lng: place.location.longitude,
      catalog: null,
      drivable: true,
      photoName: place.photos?.[0]?.name,
    };
  } catch {
    return null;
  }
}

export async function resolvePlace(text: string) {
  const alias = resolveAlias(text);
  if (alias) return alias;
  return searchPlaces(text);
}
