import Link from "next/link";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary";
type Size = "md" | "lg";

export function buttonClass(variant: Variant, size: Size, className?: string) {
  return cn(
    "inline-flex cursor-pointer items-center justify-center rounded-control font-semibold transition-colors duration-[160ms] disabled:cursor-not-allowed disabled:border disabled:border-line disabled:bg-raised disabled:text-muted disabled:opacity-100 disabled:hover:bg-raised",
    size === "lg" ? "min-h-14 px-6 text-base" : "min-h-12 px-4 text-base",
    variant === "primary"
      ? "bg-maize text-maize-ink hover:bg-maize-hover"
      : "border border-line bg-raised text-ink hover:bg-raised-hover",
    className,
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  className,
  children,
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)}>
      {children}
    </Link>
  );
}
