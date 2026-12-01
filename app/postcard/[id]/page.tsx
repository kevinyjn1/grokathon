import Link from "next/link";
import { notFound } from "next/navigation";
import { ScenicMap } from "@/components/scenic-map";
import { SiteHeader } from "@/components/site-header";
import { Button, TextLink } from "@/components/ui/button";
import { getRoute } from "@/lib/catalog";
import { getPublicRide } from "@/lib/store";

export const metadata = { title: "Postcard" };

export default async function PostcardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ride = getPublicRide(id);
  if (!ride) notFound();
  const route = getRoute(ride.scenic?.routeId || ride.plan?.routeId);
  const heading = `${route?.name || ride.scenic?.title || "The long way"} · tonight`;
  const line = ride.story || "One scenic road across Ann Arbor.";
  const stops = ride.scenic?.stops.slice(0, 1) ?? [];
  const ready = ride.status === "done";
  const photo = stops[0]?.photo;

  return (
    <div className="night-stage min-h-dvh">
      <SiteHeader>
        <TextLink href={`/ride?id=${ride.rideId}`}>Ride</TextLink>
      </SiteHeader>
      <main className="mx-auto w-full max-w-3xl px-4 pb-16 md:px-8">
        <div className="overflow-hidden rounded-card border border-line bg-surface">
          {photo?.kind === "streetview" && photo.url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo.url} alt="" className="h-56 w-full object-cover md:h-72" />
          ) : (
            <div
              className="h-56 w-full md:h-72"
              style={{
                background:
                  photo?.kind === "gradient"
                    ? `linear-gradient(160deg, ${photo.from}, ${photo.to})`
                    : "linear-gradient(160deg, #171A20, #C9A24A)",
              }}
            />
          )}
          <div className="space-y-4 p-4 md:p-6">
            <h1 className="text-display font-medium">{heading}</h1>
            <div className="h-px w-16 bg-gold" aria-hidden />
            <p className="max-w-xl text-[17px] leading-[1.4]">
              {ready ? line : "This postcard is written when the ride ends."}
            </p>
          </div>
        </div>
        <div className="mt-6">
          <ScenicMap
            routeId={route?.routeId}
            polyline={ride.scenic?.polyline ?? route?.coordinates ?? null}
            stops={ride.scenic?.stops ?? []}
            className="h-64"
          />
        </div>
        {ready ? (
          <form className="mt-6">
            <Button className="w-full" size="lg">
              Save postcard
            </Button>
          </form>
        ) : (
          <p className="mt-8">
            <Link href={`/ride?id=${ride.rideId}`} className="text-sm font-medium">
              Back to the ride
            </Link>
          </p>
        )}
      </main>
    </div>
  );
}
