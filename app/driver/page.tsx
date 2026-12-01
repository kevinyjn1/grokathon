import type { Metadata } from "next";
import { DriverConsole } from "@/components/driver/driver-console";

export const metadata: Metadata = {
  title: "Driver · The Long Way",
};

export default function DriverPage() {
  return <DriverConsole />;
}
