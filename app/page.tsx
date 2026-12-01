import { listScenicRoutes } from "@/lib/catalog";
import { ButtonLink, TextLink } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";

const HERO = "/hero/huron-river.jpg";

export default function Home() {
  const scenic = listScenicRoutes().slice(0, 3);

  return (
    <div className="night-stage min-h-dvh bg-black text-ink">
      <a
        href="#content"
        className="sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:inline-flex focus:h-12 focus:items-center focus:overflow-visible focus:bg-white focus:px-4 focus:text-black"
      >
        Skip to content
      </a>
      <section className="relative min-h-dvh overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={HERO}
          alt="Huron River Drive along the river"
          className="hero-grade absolute inset-0 h-full w-full object-cover"
        />
        <div className="hero-scrim absolute inset-0" />
        <div className="relative z-10 flex min-h-dvh flex-col">
          <header className="px-5 pt-5 md:px-8">
            <Wordmark className="text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]" />
          </header>
          <div id="content" className="mt-auto px-5 pb-10 md:px-8 md:pb-14">
            <h1 className="max-w-xl text-[34px] leading-[38px] font-semibold tracking-[-0.02em] text-white">Take the long way.</h1>
            <p className="mt-3 max-w-md text-[16px] leading-[22px] text-[#e8e8ed]">Grok picks the scenic road. You just ride.</p>
            <div className="mt-8 flex flex-col items-start gap-4">
              <ButtonLink href="/ride?new=1" size="lg" className="min-w-[220px]" data-testid="cta-plan">
                Plan a ride
              </ButtonLink>
              <TextLink href="/driver" data-testid="cta-driver" className="text-[13px] text-[#a1a1a6]">
                I drive
              </TextLink>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-5xl px-5 py-12 md:px-8">
        <h2 className="text-[22px] leading-[26px] font-semibold tracking-[-0.02em]">Roads tonight</h2>
        <ul className="mt-6 grid gap-4 md:grid-cols-3">
          {scenic.map((route) => {
            const point = route.coordinates[Math.floor(route.coordinates.length * 0.35)] ?? route.coordinates[0];
            const photo = `/api/streetview?lat=${point[0]}&lng=${point[1]}&heading=35`;
            return (
              <li key={route.routeId} className="overflow-hidden rounded-[20px] border border-line bg-surface">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo} alt="" className="h-36 w-full object-cover outline outline-1 outline-offset-[-1px] outline-white/10" />
                <div className="p-4">
                  <h3 className="text-[16px] font-semibold">{route.name}</h3>
                  <p className="mt-1 text-[13px] text-muted">+{route.extraMinutes} min scenic</p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
