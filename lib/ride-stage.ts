import { livePickupMinutes } from "@/lib/pickup-eta";
import { arrivingEtaMinutes, isArrivingPhase, tripElapsedMs } from "@/lib/ride-eta";
import { routeDisplayName } from "@/lib/ride-label";
import type { Ride } from "@/lib/types";

export type CustomerStage = "finding" | "coming" | "here" | "riding" | "arriving" | "arrived" | "cancelled";

type StageRide = Pick<Ride, "status" | "story" | "plan" | "scenic" | "destination"> & { accepted?: boolean };

function placeName(name: string | null | undefined) {
  if (!name) return null;
  if (/pierpont|north campus|duderstadt/i.test(name)) return "North Campus";
  if (/union/i.test(name)) return "Michigan Union";
  if (/ross/i.test(name)) return "Ross";
  if (/stadium|big house/i.test(name)) return "Stadium";
  const clean = name.replace(/\s*\(.*?\)\s*/g, "").trim();
  return clean || null;
}

/** Which full-screen card the rider should see. One stage, one idea. */
export function customerStage(ride: StageRide, now = Date.now()): CustomerStage {
  if (ride.status === "done") return ride.story === "Cancelled" ? "cancelled" : "arrived";
  if (!ride.plan?.driverName) return "finding";
  if (ride.status === "en_route" && ride.plan.pickupArrived && !ride.plan.tripStarted) return "here";
  if (ride.status === "en_route" && ride.plan.tripStarted) {
    return isArrivingPhase(tripElapsedMs(ride, now)) ? "arriving" : "riding";
  }
  return "coming";
}

export function stageCopy(ride: StageRide, now = Date.now()) {
  const stage = customerStage(ride, now);
  const driver = ride.plan?.driverName ?? "Your driver";
  const dest = placeName(ride.scenic?.destinationName ?? ride.destination);
  const road = routeDisplayName(ride);
  if (stage === "finding") {
    return { stage, kicker: "Finding", title: "Finding your driver", line: "Grok is matching someone for this road." };
  }
  if (stage === "coming" && ride.status === "assigned" && ride.accepted !== true) {
    return {
      stage,
      kicker: "Assigned",
      title: `Waiting for ${driver} to accept`,
      line: "The request is with them.",
    };
  }
  if (stage === "coming") {
    const minutes = livePickupMinutes(ride.plan, now);
    return {
      stage,
      kicker: "On the way",
      title: `${driver} is on the way`,
      line: minutes == null ? "Heading to your pickup." : `About ${minutes} min to you.`,
    };
  }
  if (stage === "here") {
    return { stage, kicker: "Pickup", title: `${driver} is here`, line: "Hop in when you're ready." };
  }
  if (stage === "riding") {
    return { stage, kicker: "On the ride", title: road, line: dest ? `Toward ${dest}.` : "The long way." };
  }
  if (stage === "arriving") {
    const minutes = arrivingEtaMinutes(tripElapsedMs(ride, now));
    return {
      stage,
      kicker: "Almost there",
      title: dest ? `Arriving at ${dest}` : "Almost there",
      line: `About ${minutes} min.`,
    };
  }
  if (stage === "cancelled") {
    return { stage, kicker: "Cancelled", title: "Ride cancelled", line: "You can plan another." };
  }
  return { stage, kicker: "Done", title: "You're here", line: dest ?? "Hope the long way was worth it." };
}

/** The rider can message Grok for the whole ride, including after it starts. */
export function stageAllowsTalk(stage: CustomerStage) {
  return stage !== "cancelled";
}

/** Cancel stays available until the car leaves the pickup. */
export function stageAllowsCancel(stage: CustomerStage) {
  return stage === "finding" || stage === "coming" || stage === "here";
}
