import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { AgentationToolbar } from "@/components/agentation-toolbar";
import { DrivePreviewHost } from "@/components/drive-preview-host";
import { STARTUP_BOOT, Startup } from "@/components/startup";
import { THEME_BOOT } from "@/lib/theme";
import "./globals.css";

const gtaArtDeco = localFont({
  src: [
    { path: "./fonts/gta-art-deco-regular.ttf", weight: "400", style: "normal" },
    { path: "./fonts/gta-art-deco-medium.ttf", weight: "500", style: "normal" },
    { path: "./fonts/gta-art-deco-medium.ttf", weight: "600", style: "normal" },
  ],
  variable: "--font-geist",
  display: "swap",
  adjustFontFallback: "Arial",
  fallback: ["Arial", "ui-sans-serif", "system-ui", "sans-serif"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#000000",
};

export const metadata: Metadata = {
  title: { default: "The Long Way", template: "%s · The Long Way" },
  description: "Take the long way. Scenic campus rides in Ann Arbor, guided by Grok.",
  icons: { icon: "/favicon.svg", apple: "/apple-icon.png" },
  appleWebApp: { capable: true, statusBarStyle: "black-translucent" },
  other: { "apple-mobile-web-app-capable": "yes" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${gtaArtDeco.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: STARTUP_BOOT }} />
      </head>
      <body className="min-h-full bg-canvas font-sans text-base font-normal text-ink">
        <Startup />
        {children}
        <DrivePreviewHost />
        <AgentationToolbar />
      </body>
    </html>
  );
}
