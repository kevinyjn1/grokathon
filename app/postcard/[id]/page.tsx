import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { PostcardActions } from "@/components/postcard/postcard-client";
import { ScenicMap } from "@/components/scenic-map";
import { SiteHeader } from "@/components/site-header";
import { TextLink } from "@/components/ui/button";
import { getRoute } from "@/lib/catalog";
import { loadCuratedRoutes } from "@/lib/curated-routes";
import { resolveScenicRouteId } from "@/lib/fleet-sim";
import { getPublicRide } from "@/lib/store";

export const metadata = { title: "Postcard" };

async function shareOrigin() {
  const configured = process.env.PUBLIC_BASE_URL?.trim().replace(/\/$/, "");
  if (configured) return configured;
  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") ?? headerList.get("host");
  if (!host) return "";
  const forwarded = headerList.get("x-forwarded-proto");
  const proto = forwarded ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

const LEGACY = new Set(["Arboretum", "Argo River", "Bursley Loop", "Fuller Direct", "Union Direct", "Bursley Direct"]);

function milesFromPolyline(line: [number, number][] | null | undefined) {
  if (!line || line.length < 2) return null;
  let meters = 0;
  for (let index = 1; index < line.length; index += 1) {
    const [lat1, lng1] = line[index - 1];
    const [lat2, lng2] = line[index];
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    meters += 2 * 6371000 * Math.asin(Math.sqrt(a));
  }
  return Math.round((meters / 1609.34) * 10) / 10;
}

/** Driver keeps 80% of the honest totals: $11, $14, or $18. */
function driverShare(fare: string | null) {
  const match = fare?.match(/\$(\d+)/);
  if (!match) return null;
  const total = Number(match[1]);
  if (total !== 11 && total !== 14 && total !== 18) return null;
  return Math.round(total * 0.8);
}

export default async function PostcardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ride = getPublicRide(id);
  if (!ride) notFound();

  const resolvedId = resolveScenicRouteId(ride.scenic?.routeId || ride.plan?.routeId, ride.scenic?.title ?? ride.plan?.brief);
  const curated = loadCuratedRoutes().find((route) => route.routeId === resolvedId) ?? null;
  const route = getRoute(resolvedId) ?? getRoute(ride.plan?.routeId);
  const rawName = curated?.name || route?.name || ride.scenic?.title || "The River Road";
  const routeName = LEGACY.has(rawName) ? curated?.name || "Arb & River" : rawName;
  const polyline = ride.scenic?.polyline ?? curated?.polyline ?? route?.coordinates ?? null;
  const minutes = ride.scenic?.scenicMinutes ?? curated?.durationMinutes ?? null;
  const delta = ride.scenic?.deltaMinutes ?? curated?.extraMinutes ?? route?.extraMinutes ?? null;
  const miles = milesFromPolyline(polyline);
  const stops = (
    ride.scenic?.stops?.length
      ? ride.scenic.stops
      : curated?.waypoints.map((point, index) => ({
          id: `w-${index}`,
          name: point.name,
          short: point.name,
          lat: point.lat,
          lng: point.lng,
          tags: point.tags ?? [],
          blurb: "",
          photo: { kind: "streetview" as const, from: "#161618", to: "#1f1f22" },
        }))
  )?.slice(0, 4) ?? [];

  const heroStop = stops[0] ?? curated?.waypoints[0];
  const photo =
    heroStop != null
      ? `/api/streetview?lat=${heroStop.lat}&lng=${heroStop.lng}&heading=35`
      : "/api/streetview?lat=42.310541&lng=-83.75909&heading=130";

  const meta = [
    minutes != null ? `${minutes} min` : null,
    miles != null ? `${miles} mi` : null,
    delta != null && delta > 0 ? `+${delta} min scenic` : delta === 0 ? "Direct" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const lead = delta != null && delta > 0 ? "Scenic ride. Grok picked this road." : delta === 0 ? "Direct ride." : "Your ride.";
  const share = driverShare(ride.fare);

  return (
    <div className="night-stage min-h-dvh bg-black text-ink">
      <BackButton href={`/ride?id=${ride.rideId}`} />
      <SiteHeader className="pt-[76px]">
        <TextLink href={`/ride?id=${ride.rideId}`}>Ride</TextLink>
        <TextLink href="/tours">Tours</TextLink>
      </SiteHeader>
      <main className="mx-auto w-full max-w-3xl px-5 pb-16 md:px-8">
        <div className="overflow-hidden rounded-[20px] border border-line bg-surface">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photo}
            alt={`Street view on ${routeName}`}
            data-testid="postcard-photo"
            className="h-56 w-full object-cover outline outline-1 outline-offset-[-1px] outline-white/10 md:h-72"
          />
          <div className="space-y-2 p-5 md:p-6">
            <p className="text-[13px] font-medium text-muted">{lead}</p>
            <h1 data-testid="postcard-title" className="text-[34px] leading-[38px] font-semibold tracking-[-0.02em]">
              {routeName}
            </h1>
            {meta ? <p className="text-[16px] leading-[22px] text-muted">{meta}</p> : null}
            {ride.fare ? (
              <p className="text-[16px] font-semibold" data-testid="postcard-fare">
                {ride.fare}
                {share != null ? <span className="font-medium text-muted"> · driver earns ${share}</span> : null}
              </p>
            ) : null}
            <Link href="/tours" className="inline-flex min-h-11 items-center text-[14px] font-medium text-ink">
              Campus tours for admissions
            </Link>
          </div>
        </div>

        {stops.length > 0 ? (
          <div className="mt-8">
            <h2 className="text-[13px] font-medium text-muted">Along this road</h2>
            <ul className="mt-3 space-y-3">
              {stops.map((stop, index) => (
                <li key={stop.id ?? `${stop.name}-${index}`} className="flex items-start gap-3 text-[15px]">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-[12px] font-semibold text-black">
                    {index + 1}
                  </span>
                  <span>{stop.name}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <h2 className="mt-8 text-[13px] font-medium text-muted">The road</h2>
        <div className="mt-3 overflow-hidden rounded-[20px] border border-line">
          <ScenicMap routeId={resolvedId} polyline={polyline} stops={stops} className="h-64 rounded-none" />
        </div>

        <PostcardActions shareUrl={`${await shareOrigin()}/postcard/${ride.rideId}`} />
      </main>
    </div>
  );
}
