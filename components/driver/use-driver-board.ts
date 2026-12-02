"use client";

import { useCallback, useEffect, useState } from "react";
import type { ActivityItem, Ride } from "@/lib/types";

type Board = { rides: Ride[]; activity: ActivityItem[] };
export type DriverAction = "accept" | "start" | "arrived" | "shorten" | "complete" | "accept-change" | "undo";

export function useDriverBoard(preferredRideId?: string | null) {
  const [board, setBoard] = useState<Board | null>(null);
  const [openId, setOpenId] = useState<string | null>(preferredRideId ?? null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let stop = false;
    const pull = async () => {
      try {
        const response = await fetch("/api/rides", { cache: "no-store" });
        if (!response.ok) return;
        const body = (await response.json()) as Board;
        if (stop) return;
        setBoard((current) => {
          if (!current) return body;
          const rides = body.rides.map((ride) => {
            const previous = current.rides.find((item) => item.rideId === ride.rideId);
            if (previous && previous.updatedAt > ride.updatedAt) return previous;
            return ride;
          });
          return { rides, activity: body.activity };
        });
        setOpenId((current) => {
          const named = (ride: Ride) => Boolean(ride.plan?.driverName);
          // Prefer the URL/embed ride even when it is done so the demo Done beat
          // does not fall back to a leftover Accept / queue item.
          if (preferredRideId && body.rides.some((ride) => ride.rideId === preferredRideId && named(ride))) {
            return preferredRideId;
          }
          if (current && body.rides.some((ride) => ride.rideId === current)) {
            const stillOpen = body.rides.find((ride) => ride.rideId === current);
            if (stillOpen && stillOpen.status !== "done" && named(stillOpen)) return current;
          }
          const waiting = [...body.rides]
            .filter((ride) => named(ride) && ride.status === "assigned" && !ride.accepted)
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
          if (waiting) return waiting.rideId;
          const active = body.rides.find(
            (ride) => named(ride) && (ride.status === "en_route" || (ride.status === "assigned" && ride.accepted)),
          );
          if (active) return active.rideId;
          return body.rides.find((ride) => named(ride) && ride.status !== "done")?.rideId ?? null;
        });
      } catch {
        if (!stop) setError("The board did not load.");
      }
    };
    void pull();
    const timer = setInterval(() => void pull(), 1000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [preferredRideId]);

  const open = board?.rides.find((ride) => ride.rideId === openId) ?? null;

  const run = useCallback(
    async (action: DriverAction, suggestionId?: string, rideId?: string) => {
      const id = rideId ?? open?.rideId;
      if (!id || pending) return null;
      setPending(true);
      setError(null);
      try {
        const response = await fetch(`/api/rides/${id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action, suggestionId }),
        });
        const body = (await response.json()) as { ride?: Ride; error?: string };
        if (!response.ok || !body.ride) throw new Error(body.error || "That did not update");
        const next = body.ride;
        setBoard((current) =>
          current
            ? { ...current, rides: current.rides.map((ride) => (ride.rideId === next.rideId ? next : ride)) }
            : current,
        );
        return next;
      } catch (actionError) {
        setError(actionError instanceof Error ? actionError.message : "That did not update");
        return null;
      } finally {
        setPending(false);
      }
    },
    [open?.rideId, pending],
  );

  return {
    board,
    open,
    openId,
    setOpenId,
    error,
    setError,
    pending,
    run,
  };
}

export function pickupLabel(ride: Ride) {
  if (ride.urgent) return "Pickup now · stay direct";
  if (ride.pickup?.toLowerCase().includes("union")) return "Pickup at the Union curb";
  if (ride.pickup?.toLowerCase().includes("ross")) return "Pickup at Ross";
  if (ride.pickup) return `Pickup at ${ride.pickup}`;
  return "Pickup at the Union curb";
}

export function destinationLabel(ride: Ride) {
  if (ride.destination === "Duderstadt") return "North Campus";
  if (ride.destination === "Michigan Union") return "the Union";
  return ride.destination ?? "campus";
}
