import { BookingSheet } from "@/components/booking/booking-sheet";
import { RideScreen } from "@/components/ride/ride-screen";

export const metadata = { title: "Ride" };

export default async function RidePage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; new?: string }>;
}) {
  const query = await searchParams;
  if (query.new === "1" || (!query.id && query.new !== undefined)) {
    return <BookingSheet />;
  }
  const rideId = query.id || "r_100";
  return <RideScreen rideId={rideId} />;
}
