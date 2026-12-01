import fs from "fs";
import os from "os";
import path from "path";
import { DatabaseSync } from "node:sqlite";
import { buildPlan } from "@/lib/plan";
import { getRoute } from "@/lib/routes";
import { detroitDaysAgo, nextEveningLocal, detroitLocalToIso } from "@/lib/time";

const SCHEMA_VERSION = "2";

const globalForDb = globalThis as unknown as { lumenDb?: DatabaseSync };

function databaseFile() {
  if (process.env.LUMEN_DB_PATH) return process.env.LUMEN_DB_PATH;
  // Keep the dev database outside the project. Turbopack watches the repo, and
  // a write to SQLite was restarting the dev server on every request.
  if (process.env.NODE_ENV === "production") {
    return path.join(process.cwd(), "data", "lumen.db");
  }
  return path.join(os.tmpdir(), "lumen-rides", "lumen.db");
}

function open() {
  const file = databaseFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  const hasMeta = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'meta'")
    .get() as { name?: string } | undefined;
  let version: string | undefined;
  if (hasMeta) {
    const row = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as
      | { value?: string }
      | undefined;
    version = row?.value;
  }
  if (version !== SCHEMA_VERSION) {
    db.exec(`
      DROP TABLE IF EXISTS activity;
      DROP TABLE IF EXISTS messages;
      DROP TABLE IF EXISTS rides;
      DROP TABLE IF EXISTS drivers;
      DROP TABLE IF EXISTS meta;
    `);
    migrate(db);
    seed(db);
  }
  return db;
}

function migrate(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE drivers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      car TEXT NOT NULL,
      color TEXT NOT NULL,
      plate TEXT NOT NULL,
      seats INTEGER NOT NULL,
      rating REAL NOT NULL,
      payout_cents INTEGER NOT NULL
    );
    CREATE TABLE rides (
      id TEXT PRIMARY KEY,
      customer_name TEXT NOT NULL,
      phone TEXT,
      email TEXT,
      pickup_address TEXT NOT NULL,
      route_id TEXT NOT NULL,
      scheduled_at TEXT NOT NULL,
      party_size INTEGER NOT NULL,
      notes TEXT,
      vibe TEXT,
      mood TEXT,
      persona TEXT,
      persona_detail TEXT,
      interests TEXT,
      playlist TEXT,
      narration TEXT,
      rider_brief TEXT,
      narration_index INTEGER NOT NULL DEFAULT 0,
      follow_ups TEXT,
      status TEXT NOT NULL,
      driver_id TEXT,
      pickup_time TEXT,
      price_cents INTEGER NOT NULL,
      dispatch_note TEXT,
      cancel_reason TEXT,
      payout_cents INTEGER,
      rating INTEGER,
      review_comment TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ride_id TEXT NOT NULL,
      body TEXT NOT NULL,
      author TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE activity (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT,
      ride_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX idx_rides_status ON rides(status);
    CREATE INDEX idx_messages_ride ON messages(ride_id);
    CREATE INDEX idx_activity_id ON activity(id);
  `);
  db.prepare("INSERT INTO meta (key, value) VALUES ('schema_version', ?)").run(SCHEMA_VERSION);
}

function seed(db: DatabaseSync) {
  const drivers = [
    ["maya", "Maya Chen", "734-555-0142", "2022 Volvo XC60", "Forest green", "LUM-114", 5, 4.9, 42800],
    ["jordan", "Jordan Hale", "734-555-0194", "2021 Subaru Outback", "Warm gray", "LUM-208", 5, 4.8, 26700],
    ["priya", "Priya Shah", "734-555-0160", "2023 Toyota Highlander", "Midnight blue", "LUM-330", 7, 5.0, 35100],
  ] as const;
  const insertDriver = db.prepare(
    `INSERT INTO drivers (id, name, phone, car, color, plate, seats, rating, payout_cents)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const driver of drivers) insertDriver.run(...driver);

  const lights = getRoute("south-main-lights");
  const huron = getRoute("huron-river");
  const geddes = getRoute("geddes-countryside");
  const campus = getRoute("campus-tour");
  if (!lights || !huron || !geddes || !campus) throw new Error("Route catalog failed to load");

  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  const completedAt = detroitDaysAgo(3, 18, 30);
  const tonight = detroitLocalToIso(nextEveningLocal(19, 15)) ?? new Date(Date.now() + 3 * 3600000).toISOString();
  const minute = 60 * 1000;

  const insertRide = db.prepare(
    `INSERT INTO rides (
      id, customer_name, phone, email, pickup_address, route_id, scheduled_at, party_size,
      notes, vibe, status, driver_id, pickup_time, price_cents, dispatch_note, cancel_reason,
      payout_cents, rating, review_comment, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  insertRide.run(
    "LM-2210",
    "Elena Voss",
    "734-555-0108",
    "elena@example.com",
    "218 S Main St, Ann Arbor",
    lights.id,
    completedAt,
    2,
    "Window seat if you can. It's our December tradition.",
    "Holiday lights",
    "completed",
    "maya",
    completedAt,
    lights.priceCents,
    "Maya is free and the Volvo fits two. Lights loop.",
    null,
    Math.round(lights.priceCents * 0.7),
    5,
    "The lights were worth the loop.",
    ago(3 * 86400000),
    ago(3 * 86400000 - 70 * minute),
  );
  insertRide.run(
    "LM-2218",
    "Samir Adeyemi",
    "734-555-0177",
    "samir@example.com",
    "Barton Nature Area, Ann Arbor",
    huron.id,
    ago(40 * minute),
    2,
    null,
    "Quiet",
    "en_route",
    "jordan",
    ago(40 * minute),
    huron.priceCents,
    "Jordan knows the river road.",
    null,
    null,
    null,
    null,
    ago(50 * minute),
    ago(18 * minute),
  );
  insertRide.run(
    "LM-2224",
    "June Pell",
    "734-555-0133",
    "june.pell@example.com",
    "Nichols Arboretum, 1610 Washington Heights, Ann Arbor",
    geddes.id,
    tonight,
    3,
    "Anniversary. Please take the long way.",
    "Celebration",
    "confirmed",
    "priya",
    tonight,
    geddes.priceCents,
    "Priya's Highlander fits three, and the countryside ride is hers tonight.",
    null,
    null,
    null,
    null,
    ago(2 * 3600000),
    ago(2 * 3600000),
  );
  insertRide.run(
    "LM-2408",
    "Avery Shah",
    "734-555-0148",
    "avery.shah@example.com",
    "Michigan Union, 530 S State St, Ann Arbor",
    campus.id,
    ago(25 * minute),
    2,
    "First visit. Hoping for Ross.",
    "Just because",
    "en_route",
    "maya",
    ago(25 * minute),
    campus.priceCents,
    "Prospective Ross student. Lead with the winter garden, not a speech.",
    null,
    null,
    null,
    null,
    ago(40 * minute),
    ago(12 * minute),
  );

  const insertMessage = db.prepare(
    "INSERT INTO messages (ride_id, body, author, created_at) VALUES (?, ?, ?, ?)",
  );
  insertMessage.run(
    "LM-2210",
    "You're confirmed with Maya at the time you asked for. She'll be at 218 S Main St in the forest green 2022 Volvo XC60 (LUM-114). Bundle up — South Main is glowing.",
    "grok",
    ago(3 * 86400000 - 2 * minute),
  );
  insertMessage.run(
    "LM-2210",
    "That's a wrap, Elena. Thank you for riding South Main Street Holiday Lights with Maya Chen. If you have a minute, rate the drive from 1 to 5 on this page — it goes straight to your driver.",
    "grok",
    ago(3 * 86400000 - 70 * minute),
  );
  insertMessage.run(
    "LM-2218",
    "You're confirmed with Jordan. He'll meet you at Barton Nature Area in the warm gray 2021 Subaru Outback (LUM-208). Stay off the freeway in your head; the river road is the point.",
    "grok",
    ago(48 * minute),
  );
  insertMessage.run(
    "LM-2218",
    "On my way to Barton Nature Area, Ann Arbor.",
    "driver",
    ago(18 * minute),
  );
  insertMessage.run(
    "LM-2224",
    `You're confirmed with Priya at the time you asked for. She'll be at Nichols Arboretum in the midnight blue 2023 Toyota Highlander (LUM-330). Geddes gets quiet once you're past the park.`,
    "grok",
    ago(2 * 3600000 - minute),
  );

  const insertActivity = db.prepare(
    "INSERT INTO activity (kind, title, detail, ride_id, created_at) VALUES (?, ?, ?, ?, ?)",
  );
  const entries: Array<[string, string, string, string, string]> = [
    ["webhook", "Webhook booking.requested logged (GROK_WEBHOOK_URL_BOOKING unset)", JSON.stringify({ event: "booking.requested", rideId: "LM-2210" }), "LM-2210", ago(3 * 86400000)],
    ["agent", "Grok received booking.requested for LM-2210", JSON.stringify({ event: "booking.requested" }), "LM-2210", ago(3 * 86400000 - minute)],
    ["agent", "Grok assigned Maya Chen to LM-2210", JSON.stringify({ driverId: "maya" }), "LM-2210", ago(3 * 86400000 - 2 * minute)],
    ["agent", "Grok messaged Elena", JSON.stringify({ body: "Confirmation for the lights loop." }), "LM-2210", ago(3 * 86400000 - 2 * minute)],
    ["webhook", "Webhook ride.completed logged (GROK_WEBHOOK_URL_RIDE_EVENT unset)", JSON.stringify({ event: "ride.completed", rideId: "LM-2210" }), "LM-2210", ago(3 * 86400000 - 69 * minute)],
    ["agent", "Grok received ride.completed for LM-2210", JSON.stringify({ event: "ride.completed" }), "LM-2210", ago(3 * 86400000 - 68 * minute)],
    ["agent", "Grok messaged Elena", JSON.stringify({ body: "Thank you and review request." }), "LM-2210", ago(3 * 86400000 - 68 * minute)],
    ["agent", `Payout $${(Math.round(lights.priceCents * 0.7) / 100).toFixed(2)} posted to Maya Chen`, JSON.stringify({ amountCents: Math.round(lights.priceCents * 0.7) }), "LM-2210", ago(3 * 86400000 - 67 * minute)],
    ["webhook", "Webhook booking.requested logged (GROK_WEBHOOK_URL_BOOKING unset)", JSON.stringify({ event: "booking.requested", rideId: "LM-2224" }), "LM-2224", ago(2 * 3600000)],
    ["agent", "Grok assigned Priya Shah to LM-2224", JSON.stringify({ driverId: "priya" }), "LM-2224", ago(2 * 3600000 - minute)],
    ["webhook", "Webhook booking.requested logged (GROK_WEBHOOK_URL_BOOKING unset)", JSON.stringify({ event: "booking.requested", rideId: "LM-2218" }), "LM-2218", ago(50 * minute)],
    ["agent", "Grok assigned Jordan Hale to LM-2218", JSON.stringify({ driverId: "jordan" }), "LM-2218", ago(49 * minute)],
    ["driver", "Dispatch set LM-2218 to en route", JSON.stringify({ to: "en_route" }), "LM-2218", ago(18 * minute)],
    ["agent", "Grok wrote the campus tour for Avery Shah", JSON.stringify({ routeId: "campus-tour", mood: "curious", persona: "prospective" }), "LM-2408", ago(39 * minute)],
    ["agent", "Grok assigned Maya Chen to LM-2408", JSON.stringify({ driverId: "maya" }), "LM-2408", ago(38 * minute)],
    ["driver", "Dispatch set LM-2408 to en route", JSON.stringify({ to: "en_route" }), "LM-2408", ago(12 * minute)],
  ];
  for (const entry of entries) insertActivity.run(...entry);

  const stamp = db.prepare(
    `UPDATE rides SET mood = ?, persona = ?, persona_detail = ?, interests = ?, playlist = ?, narration = ?, rider_brief = ?, narration_index = ?, follow_ups = ? WHERE id = ?`,
  );
  const plans: Array<[string, Parameters<typeof buildPlan>[0], number]> = [
    ["LM-2210", { customerName: "Elena Voss", mood: "date_night", persona: "tourist", routeId: "south-main-lights", lockRoute: true }, 4],
    ["LM-2218", { customerName: "Samir Adeyemi", mood: "sad", persona: "local", interests: "quiet", routeId: "huron-river", lockRoute: true }, 1],
    ["LM-2224", { customerName: "June Pell", mood: "celebrating", persona: "local", interests: "anniversary", routeId: "geddes-countryside", lockRoute: true }, 0],
    ["LM-2408", { customerName: "Avery Shah", mood: "curious", persona: "prospective", personaDetail: "Business, Ross", interests: "Ross, campus life", routeId: "campus-tour", lockRoute: true }, 11],
  ];
  for (const [id, spec, index] of plans) {
    const plan = buildPlan(spec);
    stamp.run(
      plan.mood,
      plan.persona,
      spec.personaDetail ?? null,
      spec.interests ?? null,
      JSON.stringify(plan.playlist),
      JSON.stringify(plan.narration),
      JSON.stringify(plan.riderBrief),
      index,
      JSON.stringify(plan.followUps),
      id,
    );
  }
  insertMessage.run(
    "LM-2408",
    "You're confirmed with Maya. She'll meet you at the Michigan Union in the forest green Volvo (LUM-114). Curious is a good way to see a campus — I'll take Ross slowly.",
    "grok",
    ago(37 * minute),
  );
  insertMessage.run(
    "LM-2408",
    "I'm in the passenger seat now. Hit play when you want the next landmark out loud.",
    "grok",
    ago(12 * minute),
  );
}

export function getDb() {
  if (!globalForDb.lumenDb) {
    globalForDb.lumenDb = open();
  }
  return globalForDb.lumenDb;
}
