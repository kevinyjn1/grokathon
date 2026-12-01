import { HttpError } from "@/lib/errors";
import { getRoute } from "@/lib/routes";
import { buildPlan } from "@/lib/plan";
import {
  addMessage,
  assignRide,
  firstName,
  getRide,
  listDrivers,
  logActivity,
  pickupLabel,
  postPayout,
  rememberFollowUps,
  setStatus,
  writePlan,
} from "@/lib/store";
import type { Driver } from "@/lib/types";

function flavor(routeId: string) {
  switch (routeId) {
    case "south-main-lights":
      return "Bundle up — South Main is glowing.";
    case "huron-river":
      return "Stay off the freeway in your head; the river road is the point.";
    case "gallup-argo":
      return "You'll hug the water most of the way.";
    case "geddes-countryside":
      return "Geddes gets quiet once you're past the park.";
    case "campus-tour":
      return "Campus from the passenger seat — I'll take the landmarks.";
    default:
      return "It's a slow one, on purpose.";
  }
}

function choosePickup(scheduledAt: string) {
  if (new Date(scheduledAt).getTime() < Date.now() + 10 * 60 * 1000) {
    return new Date(Date.now() + 20 * 60 * 1000).toISOString();
  }
  return scheduledAt;
}

function rankDrivers(drivers: Driver[], partySize: number) {
  const fitting = drivers.filter((driver) => driver.seats >= partySize);
  const pool = fitting.length > 0 ? fitting : drivers;
  return [...pool].sort((a, b) => a.activeRides - b.activeRides || b.rating - a.rating);
}

export function runBookingAgent(rideId: string) {
  const ride = getRide(rideId);
  if (!ride || ride.status !== "requested") {
    logActivity({
      kind: "agent",
      title: `Grok skipped ${rideId}`,
      detail: { reason: "Ride is no longer waiting for dispatch", status: ride?.status ?? null },
      rideId,
    });
    return;
  }
  logActivity({
    kind: "agent",
    title: `Grok received booking.requested for ${ride.id}`,
    detail: { customer: ride.customerName, route: ride.routeName, partySize: ride.partySize },
    rideId: ride.id,
  });
  const drivers = rankDrivers(listDrivers(), ride.partySize);
  const driver = drivers[0];
  if (!driver) {
    logActivity({ kind: "agent", title: `Grok found no drivers for ${ride.id}`, rideId: ride.id });
    return;
  }
  const planned = writePlan(
    ride.id,
    {
      mood: ride.mood,
      persona: ride.persona,
      personaDetail: ride.personaDetail,
      interests: ride.interests,
      routeId: ride.routeId,
      lockRoute: !ride.mood,
    },
    "grok",
  );
  const pickupTime = choosePickup(ride.scheduledAt);
  const fits = driver.seats >= planned.partySize;
  const note = fits
    ? `${firstName(driver.name)} has the lightest board, and the ${driver.car} fits ${planned.partySize}. Mood: ${planned.riderBrief?.mood ?? "unset"}.`
    : `No car comfortably seats ${planned.partySize}; assigning ${driver.name} anyway.`;
  assignRide({ rideId: ride.id, driverId: driver.id, pickupTime, note, actor: "grok" });
  const route = getRoute(planned.routeId);
  addMessage({
    rideId: ride.id,
    author: "grok",
    body: `You're confirmed with ${firstName(driver.name)} at ${pickupLabel(pickupTime)}. They'll be at ${ride.pickupAddress} in the ${driver.color.toLowerCase()} ${driver.car} (${driver.plate}). Playlist is ${planned.playlist?.name ?? "set"}, and the stops are written — press play when you're rolling. ${flavor(route?.id ?? planned.routeId)}`,
  });
}

export function runRideEventAgent(
  rideId: string,
  event: "ride.started" | "ride.completed" | "ride.cancelled" | "ride.driver_issue",
) {
  const ride = getRide(rideId);
  if (!ride) return;
  logActivity({
    kind: "agent",
    title: `Grok received ${event} for ${ride.id}`,
    detail: { status: ride.status, driverId: ride.driverId },
    rideId: ride.id,
  });

  if (event === "ride.started") {
    if (ride.status !== "en_route") return;
    const already = ride.messages.some((message) => message.body.includes("passenger seat"));
    if (!already) {
      addMessage({
        rideId: ride.id,
        author: "grok",
        body: `I'm in the passenger seat now, ${firstName(ride.customerName)}. Hit play when you want the next landmark out loud — ${ride.narration?.[0]?.title ?? "the first stop"} is ready.`,
      });
    }
    return;
  }

  if (event === "ride.completed") {
    if (ride.status !== "completed") return;
    const follow =
      ride.followUps && ride.followUps.length > 0
        ? ride.followUps
        : buildPlan({
            customerName: ride.customerName,
            mood: ride.mood,
            persona: ride.persona,
            personaDetail: ride.personaDetail,
            interests: ride.interests,
            routeId: ride.routeId,
            lockRoute: true,
          }).followUps;
    if (!ride.followUps?.length) rememberFollowUps(ride.id, follow);
    const alreadyThanked = ride.messages.some((message) => message.body.includes("rate the drive"));
    if (!alreadyThanked) {
      addMessage({
        rideId: ride.id,
        author: "grok",
        body: `That's a wrap, ${firstName(ride.customerName)}. Thank you for riding ${ride.routeName} with ${ride.driver?.name ?? "us"}. I left a few things to check out on your page. If you have a minute, rate the drive from 1 to 5 — it goes straight to your driver.`,
      });
    }
    if (ride.payoutCents == null && ride.driverId) {
      try {
        postPayout({
          rideId: ride.id,
          note: "70% of the fare, posted when the ride wrapped.",
          actor: "grok",
        });
      } catch (error) {
        if (!(error instanceof HttpError) || error.status !== 409) throw error;
      }
    }
    return;
  }

  if (event === "ride.cancelled") {
    if (ride.status !== "cancelled") return;
    const already = ride.messages.some((message) => message.body.includes("won't be charged"));
    if (!already) {
      addMessage({
        rideId: ride.id,
        author: "grok",
        body: `We're sorry, ${firstName(ride.customerName)} — this ride is cancelled and you won't be charged. Book another loop whenever you want the long way.`,
      });
    }
    return;
  }

  if (ride.status !== "needs_reassignment") return;
  const others = rankDrivers(
    listDrivers().filter((driver) => driver.id !== ride.driverId),
    ride.partySize,
  );
  if (others.length === 0) {
    addMessage({
      rideId: ride.id,
      author: "grok",
      body: `We're sorry, ${firstName(ride.customerName)} — we couldn't find another driver, so this ride is cancelled and you won't be charged.`,
    });
    void setStatus({
      rideId: ride.id,
      status: "cancelled",
      reason: "No other driver was free",
      actor: "grok",
    });
    return;
  }
  const next = others[0];
  const when = ride.pickupTime || ride.scheduledAt;
  const previous = ride.driver?.name ?? "Your driver";
  assignRide({
    rideId: ride.id,
    driverId: next.id,
    pickupTime: when,
    note: `Reassigned after a driver issue. Previously ${previous}.`,
    actor: "grok",
  });
  addMessage({
    rideId: ride.id,
    author: "grok",
    body: `Small change: ${firstName(previous)} can't take this one. ${firstName(next.name)} will meet you instead at ${pickupLabel(when)}, in the ${next.color.toLowerCase()} ${next.car} (${next.plate}). Same route.`,
  });
}
