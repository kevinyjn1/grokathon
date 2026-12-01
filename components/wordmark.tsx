import Link from "next/link";

export function Wordmark() {
  return (
    <Link href="/" className="inline-flex min-h-12 items-center gap-2 text-title font-medium whitespace-nowrap text-ink">
      <span className="size-2 shrink-0 rounded-full bg-maize" aria-hidden />
      The Long Way
    </Link>
  );
}
