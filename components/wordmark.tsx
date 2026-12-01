import Link from "next/link";
import { cn } from "@/lib/utils";

export function Wordmark({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("inline-flex min-h-10 items-center text-[15px] font-semibold tracking-[-0.02em] text-ink", className)}>
      The Long Way
    </Link>
  );
}
