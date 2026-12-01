import { BackButton } from "@/components/back-button";
import { ButtonLink, TextLink } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";

export const metadata = { title: "Campus tours" };

export default function ToursPage() {
  return (
    <div className="night-stage min-h-dvh bg-black text-ink">
      <BackButton href="/" />
      <header className="px-5 pt-[76px] md:px-8">
        <Wordmark />
      </header>
      <main className="mx-auto w-full max-w-xl px-5 py-12 md:px-8">
        <h1 className="text-[34px] leading-[38px] font-semibold tracking-[-0.02em]">Campus tours for admissions</h1>
        <p className="mt-4 text-[16px] leading-[22px] text-[#e8e8ed]">
          A scenic ride for a prospective student or a family. Grok picks the road past the Diag, Ross, and the Big House,
          and narrates it for their major.
        </p>
        <ul className="mt-6 space-y-3 text-[15px] leading-snug">
          <li className="rounded-[16px] border border-line bg-surface px-4 py-3">Base fare $11. A longer loop adds a scenic premium on the receipt.</li>
          <li className="rounded-[16px] border border-line bg-surface px-4 py-3">The driver keeps 80% of the fare.</li>
          <li className="rounded-[16px] border border-line bg-surface px-4 py-3">The same ride can run in a Tesla robotaxi.</li>
        </ul>
        <div className="mt-8 flex flex-col items-start gap-3">
          <ButtonLink href="/ride?new=1&tour=1" size="lg" data-testid="cta-tour-book">
            Book a campus tour
          </ButtonLink>
          <TextLink href="/driver">I drive</TextLink>
        </div>
      </main>
    </div>
  );
}
