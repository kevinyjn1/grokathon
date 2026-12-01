import Link from "next/link";
import { notFound } from "next/navigation";
import { AlbumArt } from "@/components/album-art";
import { ScenicMap } from "@/components/scenic-map";
import { SiteHeader } from "@/components/site-header";
import { StopCard } from "@/components/stop-card";
import { TextLink } from "@/components/ui/button";
import { getRoute } from "@/lib/catalog";
import { getPublicRide } from "@/lib/store";

export const metadata = { title: "Postcard" };

export default async function PostcardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ride = getPublicRide(id);
  if (!ride) notFound();
  const route = getRoute(ride.plan?.routeId);
  const heading = route?.name || ride.scenic?.title || "The long way";
  const stops = ride.scenic?.stops.slice(0, 3) ?? [];
  const ready = ride.status === "done";

  return (
    <div className="min-h-dvh">
      <SiteHeader>
        <TextLink href={`/ride?id=${ride.rideId}`}>Ride</TextLink>
      </SiteHeader>
      <main className="mx-auto w-full max-w-3xl px-4 pb-16 md:px-8">
        <p className="text-sm font-semibold text-maize">Postcard</p>
        <h1 className="mt-4 font-display text-display italic">{heading}</h1>
        <p className="mt-4 max-w-xl text-title">
          {ready ? ride.story || "A ride across Ann Arbor." : "This postcard is written when the ride ends."}
        </p>
        <div className="mt-8">
          <ScenicMap
            routeId={route?.routeId}
            polyline={ride.scenic?.polyline}
            stops={stops}
            className="h-80"
          />
        </div>
        {stops.length > 0 ? (
          <ul className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-3">
            {stops.map((stop) => (
              <StopCard key={stop.id} stop={stop} />
            ))}
          </ul>
        ) : null}
        <div className="mt-8 flex items-center gap-4">
          <AlbumArt soundtrackId={ride.plan?.soundtrackId ?? null} name={ride.plan?.soundtrackName ?? null} />
          <div>
            <p className="text-sm text-muted">Soundtrack</p>
            <p className="mt-2 text-title font-semibold">{ride.plan?.soundtrackName ?? "No soundtrack"}</p>
          </div>
        </div>
        {!ready ? (
          <p className="mt-8">
            <Link href={`/ride?id=${ride.rideId}`} className="text-sm font-semibold">
              Back to the ride
            </Link>
          </p>
        ) : null}
      </main>
    </div>
  );
}
