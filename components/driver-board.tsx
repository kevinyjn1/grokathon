"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RideMap } from "@/components/ride-map";
import { getRoute } from "@/lib/routes";
import { CAR_SWATCH, STATUS_LABEL, statusClass } from "@/lib/presentation";
import { ago, formatWhen, money, toDetroitInput } from "@/lib/time";
import type { ActivityItem, Driver, Ride } from "@/lib/types";

type Board = { rides: Ride[]; drivers: Driver[]; activity: ActivityItem[] };
type Filter = "all" | "new" | "confirmed" | "out" | "done";
type Pane = "jobs" | "ride" | "live";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "new", label: "New" },
  { id: "confirmed", label: "Confirmed" },
  { id: "out", label: "En route" },
  { id: "done", label: "Done" },
];

const QUICK = [
  "I'm out front whenever you're ready.",
  "Running about five minutes late.",
  "We're rolling — the route looks good tonight.",
];

export function DriverBoard() {
  const [board, setBoard] = useState<Board | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pane, setPane] = useState<Pane>("jobs");
  const [driverId, setDriverId] = useState("maya");
  const [pickupTime, setPickupTime] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"cancel" | "issue" | null>(null);
  const [reason, setReason] = useState("Rider asked to cancel");
  const [openActivity, setOpenActivity] = useState<number | null>(null);

  async function refresh() {
    const response = await fetch("/api/dispatch/board", { cache: "no-store" });
    if (!response.ok) throw new Error("The board didn't load");
    return (await response.json()) as Board;
  }

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const next = await refresh();
        if (!stop) {
          setBoard(next);
          setError(null);
        }
      } catch (reason) {
        if (!stop) setError(reason instanceof Error ? reason.message : "The board didn't load");
      } finally {
        if (!stop) setLoading(false);
      }
    }
    load();
    const timer = window.setInterval(load, 2500);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, []);

  const visible = useMemo(() => (board ? applyFilter(board.rides, filter) : []), [board, filter]);
  const resolvedId =
    selectedId && visible.some((item) => item.id === selectedId)
      ? selectedId
      : (visible.find((item) => item.status === "en_route") ?? visible[0])?.id ?? null;
  const ride = board?.rides.find((item) => item.id === resolvedId) ?? null;
  const route = ride ? getRoute(ride.routeId) : null;
  const [formRideId, setFormRideId] = useState<string | null>(null);
  if (ride && ride.id !== formRideId) {
    setFormRideId(ride.id);
    setPickupTime(toDetroitInput(ride.pickupTime || ride.scheduledAt));
    setNote("");
    setConfirm(null);
  }

  function selectRide(id: string) {
    setSelectedId(id);
    setPane("ride");
    setActionError(null);
  }

  async function post(url: string, body: unknown) {
    setBusy(true);
    setActionError(null);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "That didn't work");
      setBoard(await refresh());
      setMessage("");
      setConfirm(null);
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "That didn't work");
    } finally {
      setBusy(false);
    }
  }

  const counts = countFilters(board?.rides ?? []);

  return (
    <div className="min-h-full lg:h-screen lg:overflow-hidden">
      <header className="border-b border-[#4a3428]/80 bg-[#140e0c]">
        <div className="flex h-14 items-center justify-between gap-3 px-4">
          <div className="flex items-baseline gap-3">
            <Link href="/" className="font-serif text-xl text-[#f6efe4]">Lumen</Link>
            <span className="text-sm text-[#a89880]">Dispatch</span>
          </div>
          <p className="hidden text-sm text-[#cbbba6] sm:block">Jobs, roster, and what Grok just did.</p>
          <p className="inline-flex items-center gap-2 text-xs text-[#8eae86]">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#8eae86]" /> Live
          </p>
        </div>
      </header>

      <div className="flex gap-2 overflow-x-auto border-b border-[#4a3428] px-3 py-2 lg:hidden">
        {(["jobs", "ride", "live"] as const).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setPane(item)}
            className={`rounded-full px-3 py-1.5 text-sm ${pane === item ? "bg-[#f0a202] text-[#1a120c]" : "bg-[#2a1e17] text-[#cbbba6]"}`}
          >
            {item === "jobs" ? "Jobs" : item === "ride" ? "Ride" : "Live"}
          </button>
        ))}
      </div>

      {loading && !board ? <p className="p-6 text-[#cbbba6]">Loading the board…</p> : null}
      {error && !board ? (
        <div className="p-6">
          <p role="alert" className="text-[#ffc7b8]">{error}</p>
          <Button className="mt-3 h-11" type="button" onClick={() => window.location.reload()}>Try again</Button>
        </div>
      ) : null}

      {board ? (
        <div className="lg:grid lg:h-[calc(100vh-3.5rem)] lg:grid-cols-[320px_minmax(0,1fr)_320px]">
          <section className={`${pane === "jobs" ? "block" : "hidden"} border-[#4a3428] lg:block lg:overflow-y-auto lg:border-r`}>
            <div className="flex gap-1 overflow-x-auto p-3">
              {FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs ${filter === item.id ? "bg-[#f6efe4] text-[#1a120c]" : "bg-[#2a1e17] text-[#cbbba6]"}`}
                >
                  {item.label} {counts[item.id]}
                </button>
              ))}
            </div>
            {visible.length === 0 ? (
              <p className="px-4 py-8 text-sm text-[#a89880]">No jobs in this lane.</p>
            ) : (
              <ul className="space-y-2 px-3 pb-6">
                {visible.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => selectRide(item.id)}
                      aria-pressed={item.id === ride?.id}
                      className={`w-full rounded-2xl border p-3 text-left ${item.id === ride?.id ? "border-[#f0a202] bg-[#2a1d14]" : "border-[#4a3428] bg-[#1c1410]"}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-[#a89880]">{item.id}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] ${statusClass(item.status)}`}>{STATUS_LABEL[item.status]}</span>
                      </div>
                      <p className="mt-1 font-medium text-[#f6efe4]">{item.customerName}</p>
                      <p className="text-sm text-[#cbbba6]">{item.routeName}</p>
                      <p className="mt-1 text-xs text-[#a89880]">
                        {formatWhen(item.pickupTime || item.scheduledAt)}
                        {item.driver ? ` · ${item.driver.name.split(" ")[0]}` : ""}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={`${pane === "ride" ? "block" : "hidden"} lg:block lg:overflow-y-auto lg:p-0`}>
            {ride && route ? (
              <div className="space-y-4 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs tracking-[0.16em] text-[#f0a202] uppercase">{ride.id}</p>
                    <h1 className="font-serif text-3xl text-[#f6efe4]">{ride.customerName}</h1>
                    <p className="text-[#cbbba6]">{ride.routeName}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-serif text-2xl text-[#ffd78a]">{money(ride.priceCents)}</p>
                    <p className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-xs ${statusClass(ride.status)}`}>{STATUS_LABEL[ride.status]}</p>
                  </div>
                </div>
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <Info label="Pickup" value={ride.pickupAddress} />
                  <Info label="When" value={formatWhen(ride.scheduledAt)} />
                  <Info label="Party" value={`${ride.partySize} · ${ride.vibe ?? "No vibe"}`} />
                  <Info label="Contact" value={ride.phone || ride.email || "—"} />
                </dl>
                {ride.riderBrief ? (
                  <section className="rounded-2xl border border-[#f0a202]/40 bg-[#2a1d14] p-3">
                    <p className="text-xs tracking-[0.16em] text-[#f0a202] uppercase">Rider brief</p>
                    <p className="mt-1 text-[#f6efe4]">{ride.riderBrief.headline}</p>
                    <p className="mt-2 text-xs text-[#cbbba6]">{ride.riderBrief.persona} · {ride.riderBrief.mood}</p>
                    <ul className="mt-2 space-y-1 text-sm text-[#f6efe4]">
                      {ride.riderBrief.talkingPoints.map((point) => <li key={point}>· {point}</li>)}
                    </ul>
                  </section>
                ) : null}
                {ride.notes ? <p className="rounded-xl bg-[#2a1e17] px-3 py-2 text-sm text-[#f6efe4]">{ride.notes}</p> : null}
                {ride.dispatchNote ? <p className="text-sm text-[#a89880]">Dispatch note: {ride.dispatchNote}</p> : null}
                {ride.rating ? <p className="text-sm text-[#ffd78a]">Rated {ride.rating}{ride.reviewComment ? ` — ${ride.reviewComment}` : ""}</p> : null}

                <RideMap
                  scenic={route.scenic}
                  fast={route.fast}
                  waypoints={route.waypoints}
                  showWaypoints
                  className="h-[280px] lg:h-[300px]"
                  landmarks={(ride.narration ?? []).map((line) => ({
                    id: line.waypointId,
                    name: line.title,
                    lat: line.lat,
                    lng: line.lng,
                    tip: line.tip,
                  }))}
                  activeId={ride.narration?.[ride.narrationIndex]?.waypointId}
                  hud={ride.narration?.[ride.narrationIndex] ? { kicker: "Next", title: ride.narration[ride.narrationIndex].title } : null}
                />
                {ride.narration && ride.narration.length > 0 ? (
                  <Button
                    type="button"
                    variant="secondary"
                    className="h-11"
                    disabled={busy || ride.narrationIndex >= ride.narration.length - 1}
                    onClick={() => post(`/api/rides/${ride.id}/narration`, { index: ride.narrationIndex + 1 })}
                  >
                    Advance guide
                  </Button>
                ) : null}
                <ol className="space-y-2">
                  {route.waypoints.map((waypoint, index) => (
                    <li key={waypoint.instruction} className="flex gap-3 text-sm text-[#cbbba6]">
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#f0a202] text-xs font-semibold text-[#1a120c]">{index + 1}</span>
                      <span>{waypoint.instruction}</span>
                    </li>
                  ))}
                </ol>

                {actionError ? <p role="alert" className="rounded-xl bg-[#e36a4c]/15 px-3 py-2 text-sm text-[#ffc7b8]">{actionError}</p> : null}

                {ride.status === "requested" || ride.status === "needs_reassignment" || ride.status === "confirmed" ? (
                  <div className="space-y-3 rounded-2xl border border-[#4a3428] p-3">
                    <p className="text-sm font-medium text-[#f6efe4]">
                      {ride.status === "confirmed" ? "Reassign" : "Assign a driver"}
                    </p>
                    <label className="block text-xs text-[#a89880]">
                      Driver
                      <select
                        value={driverId}
                        onChange={(event) => setDriverId(event.target.value)}
                        className="mt-1 h-11 w-full rounded-lg border border-[#4a3428] bg-[#1a120e] px-3 text-sm text-[#f6efe4]"
                      >
                        {board.drivers.map((driver) => (
                          <option key={driver.id} value={driver.id}>
                            {driver.name} · {driver.car} · {driver.seats} seats
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs text-[#a89880]">
                      Pickup time (Ann Arbor)
                      <Input type="datetime-local" value={pickupTime} onChange={(event) => setPickupTime(event.target.value)} className="mt-1 h-11 bg-[#1a120e] text-base md:text-sm" />
                    </label>
                    <Input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Note for the log" className="h-11 bg-[#1a120e]" />
                    <Button
                      type="button"
                      className="h-11 w-full"
                      disabled={busy}
                      onClick={() => post(`/api/dispatch/rides/${ride.id}/assign`, { driverId, pickupTime, note })}
                    >
                      Assign {board.drivers.find((driver) => driver.id === driverId)?.name.split(" ")[0] ?? "driver"}
                    </Button>
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  {ride.status === "confirmed" ? (
                    <Button type="button" className="h-11" disabled={busy} onClick={() => post(`/api/dispatch/rides/${ride.id}/status`, { status: "en_route" })}>
                      Start ride
                    </Button>
                  ) : null}
                  {ride.status === "en_route" ? (
                    <Button type="button" className="h-11" disabled={busy} onClick={() => post(`/api/dispatch/rides/${ride.id}/status`, { status: "completed" })}>
                      Complete ride
                    </Button>
                  ) : null}
                  {ride.status === "confirmed" || ride.status === "en_route" ? (
                    <Button type="button" variant="secondary" className="h-11" disabled={busy} onClick={() => { setConfirm("issue"); setReason("Driver can't take this ride"); }}>
                      Driver issue
                    </Button>
                  ) : null}
                  {ride.status !== "completed" && ride.status !== "cancelled" ? (
                    <Button type="button" variant="destructive" className="h-11" disabled={busy} onClick={() => { setConfirm("cancel"); setReason("Rider asked to cancel"); }}>
                      Cancel
                    </Button>
                  ) : null}
                </div>

                {confirm ? (
                  <div className="space-y-2 rounded-2xl border border-[#4a3428] p-3">
                    <p className="text-sm text-[#f6efe4]">
                      {confirm === "issue" ? "Grok will reassign this ride and text the rider." : "Cancel the ride and tell the rider."}
                    </p>
                    <Input value={reason} onChange={(event) => setReason(event.target.value)} className="h-11 bg-[#1a120e]" />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        className="h-11"
                        disabled={busy}
                        onClick={() =>
                          post(`/api/dispatch/rides/${ride.id}/status`, {
                            status: confirm === "issue" ? "needs_reassignment" : "cancelled",
                            reason,
                          })
                        }
                      >
                        {confirm === "issue" ? "Send to Grok" : "Confirm cancel"}
                      </Button>
                      <Button type="button" variant="secondary" className="h-11" onClick={() => setConfirm(null)}>
                        Never mind
                      </Button>
                    </div>
                  </div>
                ) : null}

                <div className="space-y-2">
                  <p className="text-sm font-medium text-[#f6efe4]">Message the rider</p>
                  <div className="flex flex-wrap gap-2">
                    {QUICK.map((text) => (
                      <button
                        key={text}
                        type="button"
                        disabled={busy}
                        onClick={() => post(`/api/dispatch/rides/${ride.id}/message`, { body: text })}
                        className="rounded-full border border-[#4a3428] px-3 py-1.5 text-left text-xs text-[#cbbba6] hover:border-[#f0a202]"
                      >
                        {text}
                      </button>
                    ))}
                  </div>
                  <Textarea value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Write a note" className="min-h-20 bg-[#1a120e]" />
                  <Button type="button" variant="secondary" className="h-11" disabled={busy || !message.trim()} onClick={() => post(`/api/dispatch/rides/${ride.id}/message`, { body: message })}>
                    Send message
                  </Button>
                </div>
              </div>
            ) : (
              <p className="p-6 text-[#a89880]">Select a job to see the route and the buttons.</p>
            )}
          </section>

          <section className={`${pane === "live" ? "block" : "hidden"} border-[#4a3428] lg:block lg:overflow-y-auto lg:border-l`}>
            <div className="space-y-3 p-3">
              <h2 className="px-1 font-serif text-xl text-[#f6efe4]">Roster</h2>
              {board.drivers.map((driver) => (
                <button
                  key={driver.id}
                  type="button"
                  onClick={() => {
                    setDriverId(driver.id);
                    setPane("ride");
                  }}
                  className={`w-full rounded-2xl border p-3 text-left ${driverId === driver.id ? "border-[#f0a202]" : "border-[#4a3428]"} bg-[#1c1410]`}
                >
                  <div className="flex items-center gap-3">
                    <span className="h-8 w-8 rounded-full" style={{ background: CAR_SWATCH[driver.color] ?? "#8a6240" }} />
                    <div>
                      <p className="text-[#f6efe4]">{driver.name}</p>
                      <p className="text-xs text-[#a89880]">{driver.color} {driver.car} · {driver.plate}</p>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-[#cbbba6]">
                    {driver.onRide ? "On a ride" : driver.activeRides > 0 ? "Scheduled" : "Available"} · {money(driver.payoutCents)} paid out · {driver.rating.toFixed(1)}
                  </p>
                </button>
              ))}

              <h2 className="px-1 pt-2 font-serif text-xl text-[#f6efe4]">Activity</h2>
              <ul className="space-y-2">
                {board.activity.length === 0 ? <li className="text-sm text-[#a89880]">No activity yet.</li> : null}
                {board.activity.map((item) => (
                  <li key={item.id} className="rounded-xl bg-[#1c1410] px-3 py-2">
                    <p className="text-[11px] tracking-wide text-[#a89880] uppercase">
                      {item.kind} · {ago(item.createdAt)}
                    </p>
                    <p className="text-sm text-[#f6efe4]">{item.title}</p>
                    <button
                      type="button"
                      className="mt-1 text-xs text-[#f0a202]"
                      onClick={() => setOpenActivity(openActivity === item.id ? null : item.id)}
                    >
                      {openActivity === item.id ? "Hide payload" : "Show payload"}
                    </button>
                    {openActivity === item.id ? (
                      <pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-[#140e0c] p-2 text-[11px] leading-relaxed text-[#cbbba6]">
                        {JSON.stringify(item.detail, null, 2)}
                      </pre>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-[#a89880]">{label}</dt>
      <dd className="text-[#f6efe4]">{value}</dd>
    </div>
  );
}

function applyFilter(rides: Ride[], filter: Filter) {
  if (filter === "new") return rides.filter((ride) => ride.status === "requested" || ride.status === "needs_reassignment");
  if (filter === "confirmed") return rides.filter((ride) => ride.status === "confirmed");
  if (filter === "out") return rides.filter((ride) => ride.status === "en_route");
  if (filter === "done") return rides.filter((ride) => ride.status === "completed" || ride.status === "cancelled");
  return rides;
}

function countFilters(rides: Ride[]): Record<Filter, number> {
  return {
    all: rides.length,
    new: applyFilter(rides, "new").length,
    confirmed: applyFilter(rides, "confirmed").length,
    out: applyFilter(rides, "out").length,
    done: applyFilter(rides, "done").length,
  };
}
