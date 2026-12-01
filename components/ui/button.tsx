import Link from "next/link";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary";
type Size = "md" | "lg";

export function buttonClass(variant: Variant, size: Size, className?: string) {
  return cn(
    "inline-flex cursor-pointer items-center justify-center font-semibold transition-[transform,opacity,background-color] duration-150 ease-out enabled:active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-50",
    size === "lg" ? "h-[52px] min-h-[52px] px-6 text-base" : "h-12 min-h-12 px-5 text-base",
    "rounded-full",
    variant === "primary"
      ? "bg-white text-black hover:bg-white/92"
      : "bg-raised text-ink hover:bg-raised-hover",
    className,
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  ref,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; ref?: React.Ref<HTMLButtonElement> }) {
  return <button ref={ref} type={type} className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  className,
  children,
  ...rest
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  className?: string;
  children: React.ReactNode;
} & React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)} {...rest}>
      {children}
    </Link>
  );
}

export function TextLink({
  href,
  children,
  className,
  ...rest
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
} & React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <Link href={href} className={cn("inline-flex min-h-12 items-center text-[13px] font-medium text-muted", className)} {...rest}>
      {children}
    </Link>
  );
}
