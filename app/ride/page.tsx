import { BookingSheet } from "@/components/booking/booking-sheet";
import { RideScreen } from "@/components/ride/ride-screen";

export const metadata = { title: "Ride" };

export default async function RidePage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; new?: string; embed?: string }>;
}) {
  const query = await searchParams;
  const embed = query.embed === "1";
  if (query.new === "1" || (!query.id && query.new !== undefined)) {
    return <BookingSheet embed={embed} />;
  }
  const rideId = query.id || "r_100";
  return <RideScreen rideId={rideId} embed={embed} />;
}
