"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { applyTheme, readChoice, THEME_KEY, type ThemeChoice } from "@/lib/theme";
import { cn } from "@/lib/utils";

const OPTIONS: { id: ThemeChoice; label: string }[] = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "system", label: "System" },
];

export function useResolvedTheme(): "light" | "dark" {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof document === "undefined") return "dark";
    return document.documentElement.dataset.theme === "light" ? "light" : "dark";
  });

  useEffect(() => {
    const read = () => setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  return theme;
}

function Gear() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden className="fill-none stroke-current">
      <circle cx="12" cy="12" r="3" strokeWidth="1.8" />
      <path
        strokeWidth="1.8"
        strokeLinejoin="round"
        d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6.1 6.1l1.6 1.6M16.3 16.3l1.6 1.6M17.9 6.1l-1.6 1.6M7.7 16.3l-1.6 1.6"
      />
    </svg>
  );
}

export function SettingsButton() {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<ThemeChoice>("system");
  const [box, setBox] = useState<{ top: number; right: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (readChoice() === "system") applyTheme("system");
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      setBox({ top: rect.bottom + 8, right: Math.max(16, window.innerWidth - rect.right) });
    };
    place();
    const panel = panelRef.current;
    const current = panel?.querySelector<HTMLButtonElement>("[data-current='true']");
    (current ?? panel?.querySelector("button"))?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const items = [...panel.querySelectorAll<HTMLButtonElement>("button")];
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener("resize", place);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("resize", place);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  function choose(next: ThemeChoice) {
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
    setChoice(next);
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label="Settings"
        aria-expanded={open}
        aria-controls={open ? titleId : undefined}
        onClick={() => {
          setChoice(readChoice());
          setOpen((value) => !value);
        }}
        className="inline-flex size-12 items-center justify-center rounded-control border border-line bg-raised text-ink transition-colors duration-200 hover:bg-raised-hover"
      >
        <Gear />
      </button>
      {open && box
        ? createPortal(
            <div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              style={{ top: box.top, right: box.right }}
              className="fixed z-50 w-64 rounded-card border border-line bg-surface p-4 shadow-card"
            >
              <h2 id={titleId} className="text-sm font-semibold">
                Appearance
              </h2>
              <div className="mt-4 grid gap-2" role="radiogroup" aria-label="Theme">
                {OPTIONS.map((option) => {
                  const selected = choice === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-current={selected ? "true" : undefined}
                      onClick={() => choose(option.id)}
                      className={cn(
                        "inline-flex min-h-12 items-center rounded-control border px-4 text-base font-semibold transition-colors duration-200",
                        selected ? "border-maize bg-gold text-gold-ink" : "border-line bg-raised text-ink hover:bg-raised-hover",
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
