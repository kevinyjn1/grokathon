import { RouteStill } from "@/components/route-still";
import { ScenicMap } from "@/components/scenic-map";
import { SiteHeader } from "@/components/site-header";
import { ButtonLink, TextLink } from "@/components/ui/button";
import { listScenicRoutes } from "@/lib/catalog";

export default function Home() {
  const scenic = listScenicRoutes();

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
            <ButtonLink href="/ride?new=1">Plan a ride</ButtonLink>
          </SiteHeader>
          <div className="flex flex-1 flex-col justify-end px-4 pb-16 md:px-8">
            <div className="max-w-xl">
              <p className="text-[13px] font-medium text-maize">The Long Way</p>
              <h1 className="mt-4 text-brief font-medium text-ink md:text-display">Take the long way home.</h1>
              <p className="mt-4 max-w-md text-muted">Grok picks real scenic roads in Ann Arbor. One calm guide. One gold line on the map.</p>
              <div className="mt-8 flex flex-col gap-4 sm:flex-row">
                <ButtonLink href="/ride?new=1">Plan a ride</ButtonLink>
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
          <h2 className="text-headline font-medium">The five roads</h2>
          <p className="mt-3 max-w-xl text-muted">Approved Google Routes geometry. The map draws only these polylines.</p>
          <ul className="mt-8 grid gap-4 md:grid-cols-2">
            {scenic.map((route) => (
              <li key={route.routeId} className="overflow-hidden rounded-card border border-line bg-surface">
                <ScenicMap routeId={route.routeId} polyline={route.coordinates} stops={[]} className="h-40" />
                <div className="p-4">
                  <h3 className="text-headline font-medium">{route.name}</h3>
                  <p className="mt-2 text-[13px] text-muted">{route.destination}</p>
                  <p className="mt-3 font-semibold text-maize">+{route.extraMinutes} min</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-card border border-line bg-surface p-4 md:p-8">
          <h2 className="text-headline font-medium">If you don’t feel safe</h2>
          <p className="mt-3 max-w-xl text-muted">Say so. Grok files a direct ride with no soundtrack and no extra minutes.</p>
        </section>

        <section className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <ButtonLink href="/ride?new=1">Plan a ride</ButtonLink>
          <ButtonLink href="/drive" variant="secondary">
            Driver board
          </ButtonLink>
          <TextLink href="/ops">Grok activity</TextLink>
        </section>
        <p className="text-[13px] text-muted">AIET × SpaceXSI Grokathon</p>
      </main>
    </div>
  );
}
