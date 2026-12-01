import { SettingsButton } from "@/components/theme";
import { Wordmark } from "@/components/wordmark";
import { cn } from "@/lib/utils";

export function SiteHeader({ children, className }: { children?: React.ReactNode; className?: string }) {
  return (
    <header className={cn("flex items-center justify-between gap-4 px-4 py-4 md:px-8", className)}>
      <Wordmark />
      <nav className="flex flex-wrap items-center justify-end gap-4">
        {children}
        <SettingsButton />
      </nav>
    </header>
  );
}
