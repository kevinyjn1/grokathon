import { mapsServerKey } from "@/lib/places";
import { decodePolyline, drawableRoadLine } from "@/lib/road-line";

type LatLng = { lat: number; lng: number };

type RoutesResponse = {
  routes?: {
    duration?: string;
    polyline?: { encodedPolyline?: string };
  }[];
};

function minutesOf(duration: string | undefined) {
  if (!duration) return null;
  const match = /^(\d+(?:\.\d+)?)s$/.exec(duration);
  if (!match) return null;
  return Math.max(1, Math.round(Number(match[1]) / 60));
}

/** Real driving geometry from the Routes API. Returns null instead of a straight line. */
export async function driveBetween(input: { origin: LatLng; destination: LatLng; via?: LatLng[] }) {
  const key = mapsServerKey();
  if (!key || process.env.LONG_WAY_SKIP_REMOTE === "1") return null;
  const via = (input.via ?? []).filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lng));
  try {
    const response = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "routes.duration,routes.polyline.encodedPolyline",
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: input.origin.lat, longitude: input.origin.lng } } },
        destination: { location: { latLng: { latitude: input.destination.lat, longitude: input.destination.lng } } },
        intermediates: via.map((point) => ({
          location: { latLng: { latitude: point.lat, longitude: point.lng } },
        })),
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_UNAWARE",
      }),
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as RoutesResponse;
    const route = body.routes?.[0];
    const encoded = route?.polyline?.encodedPolyline;
    if (!encoded) return null;
    const polyline = drawableRoadLine(decodePolyline(encoded));
    const minutes = minutesOf(route?.duration);
    if (!polyline || minutes == null) return null;
    return { polyline, minutes };
  } catch {
    return null;
  }
}
