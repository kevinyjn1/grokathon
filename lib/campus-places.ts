export type CampusPlace = {
  id: string;
  name: string;
  label?: string;
  lat: number;
  lng: number;
};

/** Local place list for booking. Places API (New) is not enabled. */
export const CAMPUS_PLACES: CampusPlace[] = [
  { id: "union", name: "Michigan Union", label: "Current location", lat: 42.2752, lng: -83.7415 },
  { id: "diag", name: "Diag", lat: 42.2766, lng: -83.7404 },
  { id: "ross", name: "Ross School of Business", lat: 42.2709, lng: -83.7382 },
  { id: "pierpont", name: "North Campus (Pierpont Commons)", lat: 42.2912, lng: -83.7171 },
  { id: "duderstadt", name: "Duderstadt Center", lat: 42.2912, lng: -83.7158 },
  { id: "arb", name: "Nichols Arboretum", lat: 42.2806, lng: -83.7253 },
  { id: "gallup", name: "Gallup Park", lat: 42.2736, lng: -83.6985 },
  { id: "barton", name: "Barton Pond", lat: 42.3105, lng: -83.7591 },
  { id: "main", name: "Main Street (Liberty St)", lat: 42.279, lng: -83.7486 },
  { id: "kerrytown", name: "Kerrytown", lat: 42.2853, lng: -83.7468 },
  { id: "stadium", name: "Michigan Stadium", lat: 42.2658, lng: -83.7487 },
  { id: "blake", name: "Blake Transit Center", lat: 42.2786, lng: -83.7482 },
  { id: "amtrak", name: "Amtrak station", lat: 42.2876, lng: -83.7432 },
  { id: "big-house", name: "Big House", lat: 42.2658, lng: -83.7487 },
  { id: "burns", name: "Burns Park", lat: 42.2667, lng: -83.7267 },
];

export function getCampusPlace(id: string) {
  return CAMPUS_PLACES.find((place) => place.id === id) ?? null;
}

export function filterCampusPlaces(query: string, limit = 8) {
  const text = query.trim().toLowerCase();
  if (!text) return CAMPUS_PLACES.slice(0, limit);
  return CAMPUS_PLACES.filter((place) => place.name.toLowerCase().includes(text) || place.id.includes(text)).slice(0, limit);
}
