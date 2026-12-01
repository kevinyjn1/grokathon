import { RouteStill } from "@/components/route-still";
import { SiteHeader } from "@/components/site-header";
import { ButtonLink, TextLink } from "@/components/ui/button";
import { routes } from "@/lib/catalog";
import { streetViewStill } from "@/lib/street-still";

const SCENIC = [
  { routeId: "arboretum", variant: "arboretum" as const, lat: 42.2815, lng: -83.7253, heading: 90 },
  { routeId: "argo", variant: "argo" as const, lat: 42.289949, lng: -83.741412, heading: 20 },
  { routeId: "bursley", variant: "bursley" as const, lat: 42.2936, lng: -83.7172, heading: 40 },
];

function mapsKey() {
  return process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() || "";
}

export default function Home() {
  const key = mapsKey();

  return (
    <div className="bg-canvas text-ink">
      <a
        href="#content"
        className="sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:inline-flex focus:h-12 focus:items-center focus:overflow-visible focus:bg-gold focus:px-4 focus:text-gold-ink"
      >
        Skip to content
      </a>
      <section className="night-stage relative min-h-dvh">
        <RouteStill src={null} variant="hero" alt="South Main Street at dusk, a canopy of warm string lights" className="absolute inset-0" />
        <div className="relative z-10 flex min-h-dvh flex-col">
          <SiteHeader>
            <ButtonLink href="/ride?new=1">Book a ride</ButtonLink>
          </SiteHeader>
          <div className="flex flex-1 flex-col justify-end px-4 pb-16 md:px-8">
            <div className="max-w-xl">
              <p className="text-sm font-semibold text-maize">South Main, after dusk</p>
              <h1 className="mt-4 font-display text-brief text-ink italic md:text-display">Take the long way home.</h1>
              <p className="mt-6 max-w-md text-muted">
                A campus ride. Tell Grok how you feel. Grok files the job, then picks the road, the soundtrack, and the driver.
              </p>
              <div className="mt-8 flex flex-col gap-4 sm:flex-row">
                <ButtonLink href="/ride?new=1">Book a ride</ButtonLink>
                <ButtonLink href="/drive" variant="secondary">
                  Driver board
                </ButtonLink>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main id="content" className="mx-auto flex w-full max-w-6xl flex-col gap-16 px-4 py-16 md:px-8">
        <section>
          <h2 className="font-display text-headline">How it works</h2>
          <p className="mt-4 max-w-xl text-muted">Grok is the office manager. You talk. Grok files the job and dispatches the car.</p>
          <ol className="mt-8 grid gap-8 md:grid-cols-3">
            <li>
              <p className="font-display text-display text-maize">1</p>
              <h3 className="mt-4 text-title font-semibold">Tell Grok</h3>
              <p className="mt-4 text-muted">How you feel, and where you are going. A message is enough.</p>
            </li>
            <li>
              <p className="font-display text-display text-maize">2</p>
              <h3 className="mt-4 text-title font-semibold">Grok files the job</h3>
              <p className="mt-4 text-muted">Destination, extra minutes (0, 8, or 15), and whether you want to talk.</p>
            </li>
            <li>
              <p className="font-display text-display text-maize">3</p>
              <h3 className="mt-4 text-title font-semibold">Grok dispatches</h3>
              <p className="mt-4 text-muted">A route, a soundtrack, a driver, a one-line brief, and a pickup time.</p>
            </li>
          </ol>
        </section>

        <section>
          <h2 className="font-display text-headline">The ride</h2>
          <p className="mt-4 max-w-xl text-muted">Price is per car. Extra minutes are the time you asked for. The road may run a little longer.</p>
          <ul className="mt-8 grid gap-4 md:grid-cols-3">
            <li className="rounded-card border border-line bg-surface p-4 md:p-8">
              <p className="text-sm font-semibold text-maize">Direct</p>
              <p className="mt-4 font-display text-display">$11</p>
              <p className="mt-4 text-muted">The short road. No soundtrack. Zero extra minutes.</p>
            </li>
            <li className="rounded-card border border-line bg-surface p-4 md:p-8">
              <p className="text-sm font-semibold text-maize">Scenic</p>
              <p className="mt-4 font-display text-display">$18</p>
              <p className="mt-4 text-muted">The long loop. About 15 extra minutes, along the river.</p>
            </li>
            <li className="rounded-card border border-line bg-surface p-4 md:p-8">
              <p className="text-sm font-semibold text-maize">Reset</p>
              <p className="mt-4 font-display text-display">$14</p>
              <p className="mt-4 text-muted">A quieter scenic road and a soundtrack. About 11 extra minutes.</p>
            </li>
          </ul>
        </section>

        <section>
          <h2 className="font-display text-headline">The long roads</h2>
          <ul className="mt-8 grid gap-4 md:grid-cols-3">
            {SCENIC.map((item) => {
              const route = routes.find((entry) => entry.routeId === item.routeId);
              if (!route) return null;
              const src = key ? streetViewStill(item.lat, item.lng, item.heading, key) : null;
              return (
                <li key={route.routeId} className="overflow-hidden rounded-card border border-line bg-surface">
                  <RouteStill src={src} variant={item.variant} alt={`${route.name} along the way`} className="h-40" />
                  <div className="p-4">
                    <h3 className="font-display text-headline">{route.name}</h3>
                    <p className="mt-2 text-sm text-muted">{route.legs.join(" · ")}</p>
                    <p className="mt-4 font-semibold">+{route.extraMinutes} min</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="rounded-card border border-line bg-surface p-4 md:p-8">
          <h2 className="font-display text-headline">If you don’t feel safe</h2>
          <p className="mt-4 max-w-xl text-muted">
            Say so. Grok skips the questions and files a direct ride with no soundtrack and no extra minutes. It jumps to the top of the driver board. Jordan takes it.
          </p>
        </section>

        <section className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <ButtonLink href="/ride?new=1">Book a ride</ButtonLink>
          <ButtonLink href="/drive" variant="secondary">
            Driver board
          </ButtonLink>
          <TextLink href="/ride?id=r_100">See the Arboretum ride</TextLink>
          <TextLink href="/ops">Grok activity</TextLink>
        </section>
        <p className="text-sm text-muted">AIET × SpaceXSI Grokathon</p>
      </main>
    </div>
  );
}
