import { CustomerThread } from "@/components/customer-thread";

export const metadata = { title: "Ride" };

export default async function RidePage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; new?: string }>;
}) {
  const query = await searchParams;
  const fresh = query.new === "1";
  const rideId = fresh ? null : query.id || "r_100";
  return <CustomerThread key={fresh ? "new" : rideId} rideId={rideId} />;
}
