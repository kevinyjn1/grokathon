import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { distanceMeters } from "@/lib/route-path";

test("every River Road waypoint has a short caption and a look point within 400 m", () => {
  const file = JSON.parse(fs.readFileSync(new URL("../data/routes.json", import.meta.url), "utf8")) as {
    routes: Array<{
      id: string;
      waypoints: Array<{ name: string; lat: number; lng: number; caption?: string; blurb?: string; look?: { lat: number; lng: number } }>;
    }>;
  };
  const route = file.routes.find((item) => item.id === "huron-river-drive");
  assert.ok(route, "huron-river-drive missing");
  assert.equal(route.waypoints.length, 4);
  for (const point of route.waypoints) {
    assert.equal(typeof point.caption, "string", point.name);
    assert.ok(point.caption && point.caption.length > 0 && point.caption.length <= 40, `${point.name} caption`);
    assert.equal(point.caption?.includes("\n"), false, point.name);
    assert.equal(typeof point.blurb, "string", point.name);
    assert.ok(point.blurb && point.blurb.length > 0, point.name);
    assert.ok(point.look && Number.isFinite(point.look.lat) && Number.isFinite(point.look.lng), point.name);
    const gap = distanceMeters(point, point.look!);
    assert.ok(gap <= 400, `${point.name} look is ${Math.round(gap)} m away`);
  }
});
