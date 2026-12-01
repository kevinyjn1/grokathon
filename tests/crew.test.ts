import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const root = mkdtempSync(path.join(tmpdir(), "lw-crew-"));
process.env.LONG_WAY_DEMO_DIR = root;

test("an added driver stays on the crew and can take a ride", async () => {
  const { addDemoDriver, listDemoDrivers, pickFreeDriver, prepareRosterForRun, removeDemoDriver, setDriverDuty } =
    await import("../lib/demo/drivers");

  const added = addDemoDriver({ name: "Casey", car: "Model Y" });
  assert.equal(added.duty, "free");
  assert.equal(listDemoDrivers().some((driver) => driver.name === "Casey" && driver.car === "Model Y"), true);

  for (const id of ["alex", "sam", "priya", "y14"]) setDriverDuty(id, "busy");
  assert.equal(pickFreeDriver()?.name, "Casey");

  prepareRosterForRun();
  assert.equal(listDemoDrivers().some((driver) => driver.id === added.id), true);

  setDriverDuty(added.id, "free");
  assert.throws(() => removeDemoDriver("alex"), /original crew/);
  setDriverDuty(added.id, "off");
  removeDemoDriver(added.id);
  assert.equal(listDemoDrivers().some((driver) => driver.id === added.id), false);
});
