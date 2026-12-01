import Link from "next/link";

export function Wordmark() {
  return (
    <Link href="/" className="inline-flex items-center gap-2 text-base font-semibold text-ink">
      <span className="size-2 rounded-full bg-maize" aria-hidden />
      The Long Way
    </Link>
  );
}
