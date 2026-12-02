import Link from "next/link";

const backClass =
  "inline-flex h-12 w-fit shrink-0 items-center gap-1.5 rounded-full border border-transparent bg-white pr-4 pl-2.5 text-[15px] font-semibold tracking-[-0.011em] text-black shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-transform duration-150 ease-out active:scale-[0.96] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-white motion-reduce:transition-none motion-reduce:active:scale-100";

function Chevron() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" className="-ml-0.5 block shrink-0">
      <path
        d="M12.5 4.5 7 10l5.5 5.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Floating top-left Back. 48px tall, white on the map, so it stays obvious. */
export function BackButton({
  href,
  onClick,
  label = "Back",
  layer = "page",
  anchor = "screen",
}: {
  href?: string;
  onClick?: () => void;
  label?: string;
  /** page sits above the map. player sits above Play the drive. */
  layer?: "page" | "player";
  /** screen floats on the map. sheet sits in the card the rider is reading. */
  anchor?: "screen" | "sheet";
}) {
  const place =
    anchor === "sheet"
      ? "relative self-start"
      : `fixed left-4 top-[max(16px,env(safe-area-inset-top))] ${layer === "player" ? "z-[1400]" : "z-[1100]"}`;
  const className = `${backClass} ${place}`;
  const content = (
    <>
      <Chevron />
      <span>{label}</span>
    </>
  );
  if (onClick) {
    return (
      <button type="button" className={className} onClick={onClick} data-testid="back">
        {content}
      </button>
    );
  }
  return (
    <Link href={href ?? "/"} className={className} data-testid="back">
      {content}
    </Link>
  );
}
