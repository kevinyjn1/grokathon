import type { Metadata } from "next";
import { Inter_Tight } from "next/font/google";
import { AgentationToolbar } from "@/components/agentation-toolbar";
import { DrivePreviewHost } from "@/components/drive-preview-host";
import { THEME_BOOT } from "@/lib/theme";
import "./globals.css";

const sans = Inter_Tight({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-geist",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "The Long Way", template: "%s · The Long Way" },
  description: "Take the long way. Scenic campus rides in Ann Arbor, guided by Grok.",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="min-h-full bg-canvas font-sans text-base font-normal text-ink">
        {children}
        <DrivePreviewHost />
        <AgentationToolbar />
      </body>
    </html>
  );
}
