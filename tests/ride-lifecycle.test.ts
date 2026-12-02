import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import type { RouteOption } from "../lib/route-option-types";

const root = mkdtempSync(path.join(tmpdir(), "lw-life-"));
process.env.DATABASE_PATH = path.join(root, "rides.db");
process.env.LONG_WAY_DB_PATH = process.env.DATABASE_PATH;
process.env.LONG_WAY_DEMO_DIR = path.join(root, "demo");
process.env.LONG_WAY_SKIP_REMOTE = "1";
process.env.XAI_CONCIERGE = "0";
process.env.GROK_DEMO_AGENT = "true";
delete process.env.GROK_WEBHOOK_URL_DISPATCH;
delete process.env.GROK_WEBHOOK_URL_INTAKE;
delete process.env.GROK_WEBHOOK_URL_GUIDE;

const option: RouteOption = {
  id: "scenic-arb",
  kind: "scenic",
  title: "Arb & River",
  subtitle: "test",
  reason: "A little greener.",
  durationMinutes: 16,
  distanceMeters: 4000,
  extraMinutes: 4,
  routeId: "arb-and-river",
  tags: ["nature"],
  polyline: [
    [42.27, -83.74],
    [42.28, -83.73],
    [42.29, -83.72],
  ],
  photoLat: 42.28,
  photoLng: -83.73,
  photoHeading: 40,
};

describe("ride lifecycle", { concurrency: 1 }, () => {
test("fare is $11 / $14 / $18 and the driver keeps 80%", async () => {
  const { chooseFare, fareParts, filingFrom } = await import("../lib/interpret");
  assert.equal(chooseFare(0, false), "$11");
  assert.equal(chooseFare(4, true), "$11");
  assert.equal(chooseFare(4, false), "$14");
  assert.equal(chooseFare(10, false), "$14");
  assert.equal(chooseFare(11, false), "$18");
  assert.equal(chooseFare(15, false), "$18");
  assert.equal(fareParts(0).driver, Math.round(11 * 0.8));
  assert.equal(fareParts(8).driver, Math.round(14 * 0.8));
  assert.equal(fareParts(17).driver, Math.round(18 * 0.8));
  assert.equal(fareParts(15, true).total, 11);
  assert.equal(fareParts(15, true).driver, 9);

  const scenic = filingFrom([], {
    destination: "Duderstadt",
    extraMinutes: 8,
    talk: "silence",
    fare: "$99",
  });
  assert.equal(scenic.fare, "$14");

  const urgent = filingFrom([{ from: "rider", text: "I don't feel safe" }], {
    extraMinutes: 15,
    fare: "$18",
  });
  assert.equal(urgent.urgent, true);
  assert.equal(urgent.extraMinutes, 0);
  assert.equal(urgent.fare, "$11");
});

test("a full crew that is busy files the ride, then a free driver claims the oldest one", async () => {
  const { listDemoDrivers, prepareRosterForRun, setDriverDuty } = await import("../lib/demo/drivers");
  const { HttpError } = await import("../lib/errors");
  const { applyAction, bookRide, claimWaitingRide, fileRide, getPublicRide, postRiderMessage } = await import(
    "../lib/store"
  );

  for (const id of ["alex", "sam", "priya", "y14"]) setDriverDuty(id, "busy");
  assert.equal(prepareRosterForRun(), null);
  assert.equal(listDemoDrivers().find((driver) => driver.id === "alex")?.duty, "busy");

  const talking = await postRiderMessage(null, "North Campus", { skipFallback: true });
  const older = await fileRide(
    talking.rideId,
    {
      pickup: "Ross School of Business",
      destination: "Duderstadt",
      mood: "tired",
      talk: "silence",
      extraMinutes: 8,
      rideType: "scenic",
      urgent: false,
      fare: "$99",
    },
    { skipFallback: true },
  );
  assert.equal(older.status, "filed");
  assert.equal(older.plan, null);
  assert.equal(older.fare, "$14");

  const booked = await bookRide({
    pickupId: "union",
    destinationId: "pierpont",
    option,
    driverName: "Alex",
  });
  assert.equal(booked.status, "filed");
  assert.equal(booked.plan?.driverName ?? null, null);
  assert.equal(booked.fare, "$14");
  assert.equal(listDemoDrivers().find((driver) => driver.id === "alex")?.duty, "busy");
  assert.throws(
    () => applyAction(booked.rideId, "accept"),
    (error: unknown) => error instanceof HttpError && error.status === 409,
  );

  setDriverDuty("sam", "free");
  const claimed = claimWaitingRide("Sam");
  assert.ok(claimed);
  assert.equal(claimed.rideId, older.rideId);
  assert.equal(claimed.status, "assigned");
  assert.equal(claimed.plan?.driverName, "Sam");
  assert.equal(listDemoDrivers().find((driver) => driver.id === "sam")?.duty, "busy");
  assert.equal(getPublicRide(booked.rideId)?.status, "filed");
  assert.equal(getPublicRide(booked.rideId)?.plan?.driverName ?? null, null);

  const accepted = applyAction(claimed.rideId, "accept");
  assert.equal(accepted.accepted, true);
  assert.throws(
    () => applyAction(claimed.rideId, "start"),
    (error: unknown) => error instanceof HttpError && error.status === 409,
  );
  const arrived = applyAction(claimed.rideId, "arrived");
  assert.equal(arrived.status, "en_route");
  assert.equal(arrived.plan?.tripStarted ?? false, false);
  assert.throws(
    () => applyAction(claimed.rideId, "complete"),
    (error: unknown) => error instanceof HttpError && error.status === 409,
  );
  const started = applyAction(claimed.rideId, "start");
  assert.equal(started.plan?.tripStarted, true);
  const done = applyAction(claimed.rideId, "complete");
  assert.equal(done.status, "done");
  assert.equal(done.plan?.driverName, "Sam");

  let stepped = applyAction(done.rideId, "undo");
  assert.equal(stepped.status, "en_route");
  assert.equal(stepped.plan?.tripStarted, true);
  stepped = applyAction(done.rideId, "undo");
  assert.equal(stepped.plan?.tripStarted ?? false, false);
  assert.equal(stepped.plan?.pickupArrived, true);
  stepped = applyAction(done.rideId, "undo");
  assert.equal(stepped.status, "assigned");
  assert.equal(stepped.plan?.pickupArrived ?? false, false);
  stepped = applyAction(done.rideId, "undo");
  assert.equal(stepped.accepted, false);
  applyAction(done.rideId, "accept");
  applyAction(done.rideId, "arrived");
  applyAction(done.rideId, "start");
  applyAction(done.rideId, "complete");

  setDriverDuty("priya", "free");
  const second = claimWaitingRide("Priya");
  assert.ok(second);
  assert.equal(second.rideId, booked.rideId);
  assert.equal(second.plan?.driverName, "Priya");
  assert.equal(listDemoDrivers().find((driver) => driver.id === "priya")?.duty, "busy");
  assert.equal(listDemoDrivers().find((driver) => driver.id === "alex")?.duty, "busy");
  assert.equal(getPublicRide(done.rideId)?.status, "done");

  const unsafe = await postRiderMessage(null, "I don't feel safe");
  assert.equal(unsafe.status, "filed");
  assert.equal(unsafe.plan?.driverName ?? null, null);
  assert.equal(unsafe.fare, "$11");
  assert.equal(listDemoDrivers().find((driver) => driver.id === "alex")?.duty, "busy");

  setDriverDuty("y14", "free");
  const taxi = claimWaitingRide("Robotaxi Y-14");
  assert.equal(taxi?.rideId, unsafe.rideId);
  assert.equal(taxi?.plan?.driverName, "Robotaxi Y-14");
  assert.equal(listDemoDrivers().find((driver) => driver.id === "y14")?.duty, "busy");

  const asked = await postRiderMessage(null, "i feel so sad");
  assert.equal(asked.status, "talking");
  const ross = await postRiderMessage(asked.rideId, "i want to go to ross building");
  assert.equal(ross.status, "filed");
  assert.equal(ross.plan?.driverName ?? null, null);
  assert.equal(listDemoDrivers().find((driver) => driver.id === "alex")?.duty, "busy");
  assert.equal(claimWaitingRide("Alex"), null);
  assert.equal(getPublicRide(ross.rideId)?.status, "filed");
  assert.equal(getPublicRide(done.rideId)?.status, "done");
});

test("a live ride answers the rider and keeps the same driver", async () => {
  const { setDriverDuty } = await import("../lib/demo/drivers");
  const { bookRide, postRiderMessage, replyToRider } = await import("../lib/store");
  setDriverDuty("alex", "free");
  const booked = await bookRide({
    pickupId: "union",
    destinationId: "pierpont",
    option,
    driverName: "Alex",
  });
  assert.equal(booked.plan?.driverName, "Alex");
  assert.equal(booked.status, "assigned");

  const quieter = await postRiderMessage(booked.rideId, "keep it quiet");
  assert.equal(quieter.status, "assigned");
  assert.equal(quieter.plan?.driverName, "Alex");
  assert.equal(quieter.messages.at(-1)?.from, "grok");
  assert.match(quieter.messages.at(-1)?.text ?? "", /quiet/i);
  assert.equal(quieter.scenic?.routeId, "huron-river-drive");

  const fare = await postRiderMessage(booked.rideId, "how much is the fare");
  assert.equal(fare.messages.at(-1)?.from, "grok");
  assert.match(fare.messages.at(-1)?.text ?? "", /\$\d+/);
  assert.equal(fare.plan?.driverName, "Alex");

  const fromGrok = replyToRider(booked.rideId, "I can also add lights if you want.");
  assert.equal(fromGrok.messages.at(-1)?.text, "I can also add lights if you want.");
  assert.equal(fromGrok.status, "assigned");
});
});
