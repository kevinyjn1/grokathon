import type { Metadata } from "next";
import { DriverConsole } from "@/components/driver/driver-console";

export const metadata: Metadata = {
  title: "Driver",
};

export default async function DriverPage({
  searchParams,
}: {
  searchParams: Promise<{ embed?: string; id?: string }>;
}) {
  const query = await searchParams;
  return <DriverConsole embed={query.embed === "1"} rideId={query.id ?? null} />;
}
