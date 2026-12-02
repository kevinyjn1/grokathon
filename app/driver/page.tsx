import type { Metadata } from "next";
import { DriverConsole } from "@/components/driver/driver-console";

export const metadata: Metadata = {
  title: "Driver",
};

export default async function DriverPage({
  searchParams,
}: {
  searchParams: Promise<{ embed?: string; id?: string; auto?: string }>;
}) {
  const query = await searchParams;
  const embedFlag = Array.isArray(query.embed) ? query.embed[0] : query.embed;
  const rideFlag = Array.isArray(query.id) ? query.id[0] : query.id;
  const autoFlag = Array.isArray(query.auto) ? query.auto[0] : query.auto;
  return <DriverConsole embed={embedFlag === "1"} rideId={rideFlag ?? null} auto={autoFlag === "1"} />;
}
