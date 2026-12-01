import { createHash } from "crypto";
import fs from "fs";
import path from "path";
import { connection, type NextRequest } from "next/server";
import { mapsServerKey } from "@/lib/places";

export const runtime = "nodejs";

const CACHE_DIR = path.join(process.cwd(), "public", "sv");
const HERO_DIR = path.join(process.cwd(), "public", "hero");

function cacheKey(lat: number, lng: number, heading: number, size: string) {
  return createHash("sha1").update(`${lat.toFixed(5)},${lng.toFixed(5)},${heading},${size}`).digest("hex");
}

async function fetchStreetView(lat: number, lng: number, heading: number, size: string) {
  const key = mapsServerKey();
  if (!key) return null;
  const url = new URL("https://maps.googleapis.com/maps/api/streetview");
  url.searchParams.set("size", size);
  url.searchParams.set("location", `${lat},${lng}`);
  url.searchParams.set("heading", String(Math.round(heading)));
  url.searchParams.set("fov", "80");
  url.searchParams.set("pitch", "0");
  url.searchParams.set("source", "outdoor");
  url.searchParams.set("key", key);
  const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!response.ok) return null;
  const type = response.headers.get("content-type") ?? "";
  if (!type.includes("image")) return null;
  return Buffer.from(await response.arrayBuffer());
}

export async function GET(req: NextRequest) {
  await connection();
  const lat = Number(req.nextUrl.searchParams.get("lat"));
  const lng = Number(req.nextUrl.searchParams.get("lng"));
  const heading = Number(req.nextUrl.searchParams.get("heading") ?? "0");
  const size = req.nextUrl.searchParams.get("size") === "hero" ? "1280x720" : "640x400";
  const hero = req.nextUrl.searchParams.get("hero") === "1";

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return new Response("lat and lng required", { status: 400 });
  }

  const dir = hero ? HERO_DIR : CACHE_DIR;
  fs.mkdirSync(dir, { recursive: true });
  const name = `${cacheKey(lat, lng, heading, size)}.jpg`;
  const file = path.join(dir, name);

  if (fs.existsSync(file)) {
    const bytes = fs.readFileSync(file);
    return new Response(bytes, {
      headers: {
        "content-type": "image/jpeg",
        "cache-control": "public, max-age=86400",
      },
    });
  }

  try {
    const bytes = await fetchStreetView(lat, lng, Number.isFinite(heading) ? heading : 0, size);
    if (!bytes) return new Response("Street View unavailable", { status: 404 });
    fs.writeFileSync(file, bytes);
    if (hero) {
      const alias = path.join(HERO_DIR, "huron-river.jpg");
      fs.writeFileSync(alias, bytes);
    }
    return new Response(bytes, {
      headers: {
        "content-type": "image/jpeg",
        "cache-control": "public, max-age=86400",
      },
    });
  } catch {
    return new Response("Street View failed", { status: 502 });
  }
}
