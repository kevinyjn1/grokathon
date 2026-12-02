import fs from "fs";
import os from "os";
import path from "path";
import { DatabaseSync } from "node:sqlite";

const SCHEMA_VERSION = "1";

const globalForDb = globalThis as unknown as { longWayDb?: DatabaseSync };

function databaseFile() {
  if (process.env.LONG_WAY_DB_PATH) return process.env.LONG_WAY_DB_PATH;
  if (process.env.DATABASE_PATH) return process.env.DATABASE_PATH;
  // Keep the dev database outside the project. Turbopack watches the repo, and
  // a write to SQLite was restarting the dev server on every request.
  if (process.env.NODE_ENV === "production") return path.join(process.cwd(), "data", "rides.db");
  return path.join(os.tmpdir(), "long-way", "rides.db");
}

function open() {
  const file = databaseFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA busy_timeout = 5000");
  db.exec("PRAGMA foreign_keys = ON");
  const hasMeta = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'meta'").get() as
    | { name?: string }
    | undefined;
  let version: string | undefined;
  if (hasMeta) {
    const row = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as { value?: string } | undefined;
    version = row?.value;
  }
  if (version !== SCHEMA_VERSION) {
    db.exec(`
      DROP TABLE IF EXISTS activity;
      DROP TABLE IF EXISTS messages;
      DROP TABLE IF EXISTS rides;
      DROP TABLE IF EXISTS riders;
      DROP TABLE IF EXISTS meta;
    `);
    migrate(db);
    seed(db);
  }
  ensureConcierge(db);
  return db;
}

function ensureConcierge(db: DatabaseSync) {
  const columns = db.prepare("PRAGMA table_info(rides)").all() as { name?: string }[];
  const names = new Set(columns.map((column) => column.name));
  if (!names.has("scenic")) db.exec("ALTER TABLE rides ADD COLUMN scenic TEXT");
  if (!names.has("rider_id")) db.exec("ALTER TABLE rides ADD COLUMN rider_id TEXT");
  if (!names.has("suggestions")) db.exec("ALTER TABLE rides ADD COLUMN suggestions TEXT");
  if (!names.has("story")) db.exec("ALTER TABLE rides ADD COLUMN story TEXT");
  if (!names.has("persona")) db.exec("ALTER TABLE rides ADD COLUMN persona TEXT");
  if (!names.has("major")) db.exec("ALTER TABLE rides ADD COLUMN major TEXT");
  if (!names.has("occasion")) db.exec("ALTER TABLE rides ADD COLUMN occasion TEXT");
  if (!names.has("offer")) db.exec("ALTER TABLE rides ADD COLUMN offer TEXT");
  db.exec(`
    CREATE TABLE IF NOT EXISTS riders (
      id TEXT PRIMARY KEY,
      name TEXT,
      profile TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

function migrate(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE rides (
      id TEXT PRIMARY KEY,
      status TEXT NOT NULL,
      pickup TEXT,
      destination TEXT,
      mood TEXT,
      talk TEXT,
      extra_minutes INTEGER,
      ride_type TEXT,
      urgent INTEGER NOT NULL DEFAULT 0,
      fare TEXT,
      accepted INTEGER NOT NULL DEFAULT 0,
      plan TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ride_id TEXT NOT NULL,
      author TEXT NOT NULL,
      body TEXT NOT NULL,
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
  `);
  db.prepare("INSERT INTO meta (key, value) VALUES ('schema_version', ?)").run(SCHEMA_VERSION);
}

function seed(db: DatabaseSync) {
  const now = Date.now();
  const ago = (ms: number) => new Date(now - ms).toISOString();
  const minute = 60 * 1000;

  const insertRide = db.prepare(
    `INSERT INTO rides (
      id, status, pickup, destination, mood, talk, extra_minutes, ride_type, urgent, fare, accepted, plan, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertMessage = db.prepare(
    "INSERT INTO messages (ride_id, author, body, created_at) VALUES (?, ?, ?, ?)",
  );
  const insertActivity = db.prepare(
    "INSERT INTO activity (kind, title, detail, ride_id, created_at) VALUES (?, ?, ?, ?, ?)",
  );

  const northPlan = {
    routeId: "arboretum",
    soundtrackId: "soft-landing",
    soundtrackName: "Soft Landing",
    driverName: "Alex",
    brief: "Post-exam low. Stay quiet unless they start. River way adds about 11 minutes.",
    pickupTime: "6:22 PM",
  };
  const urgentPlan = {
    routeId: "union-direct",
    soundtrackId: null,
    soundtrackName: null,
    driverName: "Jordan",
    brief: "Does not feel safe. Direct route only. No soundtrack. No extra time. Don't make them talk.",
    pickupTime: "6:24 PM",
  };

  insertRide.run(
    "r_200",
    "assigned",
    "Central Campus",
    "Michigan Union",
    "unsafe",
    "silence",
    0,
    "direct",
    1,
    "$11",
    0,
    JSON.stringify(urgentPlan),
    ago(30 * minute),
    ago(28 * minute),
  );
  const urgentMessages: [string, string, string][] = [
    ["rider", "I don't feel safe", ago(30 * minute)],
    [
      "grok",
      "Jordan is on the way, direct, no soundtrack. Pickup at Central Campus, 6:24 PM. $11.",
      ago(29 * minute),
    ],
  ];
  for (const [author, body, at] of urgentMessages) insertMessage.run("r_200", author, body, at);

  insertRide.run(
    "r_100",
    "assigned",
    "Ross School of Business",
    "Duderstadt",
    "post-exam low",
    "silence",
    8,
    "reset",
    0,
    "$14",
    0,
    JSON.stringify(northPlan),
    ago(8 * minute),
    ago(4 * minute),
  );
  const northMessages: [string, string, string][] = [
    ["rider", "I'm sad, I need to go to North Campus", ago(8 * minute)],
    ["grok", "North Campus. How many extra minutes do you want — 0, 8, or 15?", ago(7 * minute)],
    ["rider", "8", ago(6 * minute)],
    ["grok", "On the way: silence, talk only if you start, or a chat?", ago(5 * minute)],
    ["rider", "silence", ago(4 * minute + 20 * 1000)],
    [
      "grok",
      "Maya has the Arboretum route. Soft Landing is on. Pickup at Ross School of Business, 6:22 PM. $14.",
      ago(4 * minute),
    ],
  ];
  for (const [author, body, at] of northMessages) insertMessage.run("r_100", author, body, at);

  const events: [string, string, string, string][] = [
    ["webhook", "Intake webhook not configured", "r_200", ago(30 * minute)],
    ["agent", "Filed r_200 · Michigan Union · direct · urgent", "r_200", ago(29 * minute)],
    ["webhook", "Dispatch webhook not configured", "r_200", ago(29 * minute)],
    ["agent", "Plan for r_200 · Jordan · union-direct · no soundtrack", "r_200", ago(28 * minute)],
    ["webhook", "Intake webhook not configured", "r_100", ago(8 * minute)],
    ["agent", "Filed r_100 · Duderstadt · 8 min · silence", "r_100", ago(4 * minute)],
    ["webhook", "Dispatch webhook not configured", "r_100", ago(4 * minute)],
    ["agent", "Plan for r_100 · Maya · arboretum · Soft Landing", "r_100", ago(4 * minute)],
  ];
  for (const [kind, title, rideId, at] of events) insertActivity.run(kind, title, null, rideId, at);
}

export function getDb() {
  if (!globalForDb.longWayDb) globalForDb.longWayDb = open();
  else ensureConcierge(globalForDb.longWayDb);
  return globalForDb.longWayDb;
}
