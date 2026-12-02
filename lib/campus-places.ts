export type CampusPlace = {
  id: string;
  name: string;
  label?: string;
  lat: number;
  lng: number;
};

/**
 * Curb-accessible pickup/drop-off points on drivable roads only.
 * Coordinates sit on the road so routes start and end on asphalt.
 */
export const CAMPUS_PLACES: CampusPlace[] = [
  { id: "union", name: "Michigan Union", label: "Current location", lat: 42.27505, lng: -83.74255 },
  { id: "ross", name: "Ross School of Business", lat: 42.27255, lng: -83.73795 },
  { id: "pierpont", name: "North Campus (Pierpont Commons)", lat: 42.29155, lng: -83.71755 },
  { id: "gallup", name: "Gallup Park", lat: 42.27335, lng: -83.69085 },
  { id: "kerrytown", name: "Kerrytown", lat: 42.28555, lng: -83.74685 },
  { id: "main", name: "Main Street", lat: 42.27915, lng: -83.74865 },
  { id: "stadium", name: "Michigan Stadium", lat: 42.26595, lng: -83.74885 },
  { id: "blake", name: "Blake Transit Center", lat: 42.27855, lng: -83.74835 },
  { id: "amtrak", name: "Amtrak station", lat: 42.28775, lng: -83.74305 },
  { id: "arb", name: "Nichols Arboretum", lat: 42.28085, lng: -83.72615 },
  { id: "barton", name: "Barton Pond", lat: 42.31055, lng: -83.75915 },
  { id: "duderstadt", name: "Duderstadt Center", lat: 42.29145, lng: -83.71655 },
];

export function getCampusPlace(id: string) {
  return CAMPUS_PLACES.find((place) => place.id === id) ?? null;
}

export function campusPlaceByName(name: string | null | undefined) {
  if (!name) return null;
  return CAMPUS_PLACES.find((place) => place.name === name) ?? null;
}

export function filterCampusPlaces(query: string, limit = 8) {
  const text = query.trim().toLowerCase();
  if (!text) return CAMPUS_PLACES.slice(0, limit);
  return CAMPUS_PLACES.filter((place) => place.name.toLowerCase().includes(text) || place.id.includes(text)).slice(0, limit);
}
