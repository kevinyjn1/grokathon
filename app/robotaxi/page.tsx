import type { Metadata } from "next";
import { RobotaxiPageClient } from "@/components/robotaxi/robotaxi-page-client";

export const metadata: Metadata = {
  title: "Tesla Robotaxi · The Long Way",
};

export default function RobotaxiPage() {
  return <RobotaxiPageClient />;
}
