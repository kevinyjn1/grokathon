import type { Metadata } from "next";
import { RobotaxiPageClient } from "@/components/robotaxi/robotaxi-page-client";

export const metadata: Metadata = {
  title: "Tesla Robotaxi",
};

export default function RobotaxiPage() {
  return <RobotaxiPageClient />;
}
