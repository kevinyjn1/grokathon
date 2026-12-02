import { RideFlow } from "@/components/ride/ride-flow";

export const metadata = { title: "Ride" };

export default async function RidePage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; new?: string; embed?: string; tour?: string }>;
}) {
  const query = await searchParams;
  const embed = query.embed === "1";
  const fresh = query.new === "1" || !query.id;
  return (
    <RideFlow
      embed={embed}
      tour={query.tour === "1"}
      initialRideId={fresh ? null : query.id}
    />
  );
}
