import type { Metadata } from "next";
import { StoryBoard } from "@/components/board/story-board";

export const metadata: Metadata = {
  title: "Board",
  description: "Customer app, Grok Bot, and crew side by side.",
};

export default function DemoPage() {
  return <StoryBoard />;
}
