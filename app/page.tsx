import { ButtonLink } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";

export default function Home() {
  return (
    <div className="flex min-h-dvh flex-col px-4 py-8 md:px-16">
      <Wordmark />
      <main id="content" className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center py-16">
        <p className="text-sm font-semibold text-maize">Ann Arbor</p>
        <h1 className="mt-4 text-brief font-semibold">The Long Way</h1>
        <p className="mt-6 max-w-md text-muted">
          Tell Grok how you feel and where you are going. A driver gets a route, a soundtrack, and a short brief.
        </p>
        <div className="mt-8 flex flex-col gap-4 sm:flex-row">
          <ButtonLink href="/ride">Rider</ButtonLink>
          <ButtonLink href="/drive" variant="secondary">
            Driver
          </ButtonLink>
        </div>
      </main>
      <p className="text-sm text-muted">AIET × SpaceXSI Grokathon</p>
    </div>
  );
}
