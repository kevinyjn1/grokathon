export const THEME_KEY = "long-way-theme";

export type ThemeChoice = "light" | "dark" | "system";

export function readChoice(): ThemeChoice {
  try {
    const value = localStorage.getItem(THEME_KEY);
    if (value === "light" || value === "dark" || value === "system") return value;
  } catch {
    // Private browsing can refuse storage. System follows the OS.
  }
  return "system";
}

export function applyTheme(choice: ThemeChoice) {
  const dark = choice === "dark" || (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;
  root.dataset.theme = dark ? "dark" : "light";
  root.dataset.themeChoice = choice;
  root.style.colorScheme = dark ? "dark" : "light";
}

export const THEME_BOOT = `(function(){try{var k="long-way-theme";var c=localStorage.getItem(k);if(c!=="light"&&c!=="dark")c="system";var dark=c==="dark"||(c==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.dataset.theme=dark?"dark":"light";r.dataset.themeChoice=c;r.style.colorScheme=dark?"dark":"light";}catch(e){}})();`;
