import type { Metadata } from "next";
import { DemoConsole } from "@/components/demo/demo-console";

export const metadata: Metadata = {
  title: "Demo",
  description: "Judge view: rider, Grok Bot, and crew side by side.",
};

export default function DemoPage() {
  return <DemoConsole />;
}
