import { BookingSheet } from "@/components/booking/booking-sheet";
import { RideScreen } from "@/components/ride/ride-screen";

export const metadata = { title: "Ride" };

export default async function RidePage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; new?: string; embed?: string; tour?: string }>;
}) {
  const query = await searchParams;
  const embed = query.embed === "1";
  if (query.new === "1" || !query.id) {
    return <BookingSheet embed={embed} tour={query.tour === "1"} />;
  }
  return <RideScreen rideId={query.id} embed={embed} />;
}
