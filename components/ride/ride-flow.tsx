"use client";

import { useState } from "react";
import { BookingSheet } from "@/components/booking/booking-sheet";
import { RideScreen } from "@/components/ride/ride-screen";
import { cn } from "@/lib/utils";

/** Booking stays mounted under the ride, so Back returns to the question you just left. */
export function RideFlow({
  embed = false,
  tour = false,
  initialRideId = null,
  onBooked,
}: {
  embed?: boolean;
  tour?: boolean;
  initialRideId?: string | null;
  onBooked?: (rideId: string) => void;
}) {
  const [rideId, setRideId] = useState<string | null>(initialRideId);
  const [showRide, setShowRide] = useState(Boolean(initialRideId));
  const riding = Boolean(showRide && rideId);

  return (
    <div className={cn("relative min-h-0", embed ? "h-full" : "h-dvh")}>
      <div className={cn("absolute inset-0", riding && "invisible pointer-events-none")} aria-hidden={riding}>
        <BookingSheet
          embed={embed}
          tour={tour}
          onBooked={(id) => {
            setRideId(id);
            setShowRide(true);
            onBooked?.(id);
          }}
        />
      </div>
      {riding && rideId ? (
        <div className="absolute inset-0">
          <RideScreen rideId={rideId} embed={embed} onBack={() => setShowRide(false)} />
        </div>
      ) : null}
    </div>
  );
}
