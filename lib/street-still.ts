export function streetViewStill(lat: number, lng: number, heading: number, key: string, size = "800x450") {
  const params = new URLSearchParams({
    size,
    location: `${lat},${lng}`,
    fov: "80",
    heading: String(Math.round(heading)),
    pitch: "0",
    source: "outdoor",
    key,
  });
  return `https://maps.googleapis.com/maps/api/streetview?${params}`;
}
