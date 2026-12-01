import { mapsServerKey } from "@/lib/places";
import type { ScenicStop } from "@/lib/types";

/** Street View only when metadata says the panorama exists. Otherwise the gradient stays. */
export async function enrichStopPhoto(stop: ScenicStop): Promise<ScenicStop> {
  const key = mapsServerKey();
  if (!key || process.env.LONG_WAY_SKIP_REMOTE === "1" || stop.photo.kind === "streetview") return stop;
  try {
    const metadata = new URL("https://maps.googleapis.com/maps/api/streetview/metadata");
    metadata.searchParams.set("location", `${stop.lat},${stop.lng}`);
    metadata.searchParams.set("source", "outdoor");
    metadata.searchParams.set("key", key);
    const response = await fetch(metadata, { signal: AbortSignal.timeout(800) });
    if (!response.ok) return stop;
    const body = (await response.json()) as { status?: string };
    if (body.status !== "OK") return stop;
    const image = new URL("https://maps.googleapis.com/maps/api/streetview");
    image.searchParams.set("size", "640x360");
    image.searchParams.set("location", `${stop.lat},${stop.lng}`);
    image.searchParams.set("source", "outdoor");
    image.searchParams.set("key", key);
    return { ...stop, photo: { ...stop.photo, kind: "streetview", url: image.toString() } };
  } catch {
    return stop;
  }
}

export async function enrichStops(stops: ScenicStop[]) {
  return Promise.all(stops.map((stop) => enrichStopPhoto(stop)));
}
