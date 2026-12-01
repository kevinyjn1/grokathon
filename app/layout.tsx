import type { Metadata } from "next";
import { Geist, Instrument_Serif } from "next/font/google";
import { THEME_BOOT } from "@/lib/theme";
import "./globals.css";

const geist = Geist({
  subsets: ["latin"],
  weight: ["400", "600"],
  variable: "--font-geist",
  display: "swap",
});

const display = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "The Long Way", template: "%s · The Long Way" },
  description: "Take the long way home. Campus rides in Ann Arbor, with Grok as the office manager.",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${geist.variable} ${display.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="min-h-full bg-canvas font-sans text-base text-ink">{children}</body>
    </html>
  );
}
