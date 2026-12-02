import { drawableRoadLine } from "@/lib/road-line";
import { getGlideRoute, listGlideRoutes } from "@/lib/polyline";

type DriveLine = [number, number][];
type DrivePreviewListener = () => void;
type DrivePreviewState = { active: string | null; warm: string | null; line: DriveLine | null };

function rideLine(line: DriveLine | null | undefined) {
  return drawableRoadLine(line ?? null);
}

function sameRideLine(a: DriveLine | null, b: DriveLine | null) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length || a.length === 0) return false;
  const last = a.length - 1;
  return a[0][0] === b[0][0] && a[0][1] === b[0][1] && a[last][0] === b[last][0] && a[last][1] === b[last][1];
}

/**
 * The filmed drive for this route, or nothing.
 * A direct trip, or a place we never filmed, must not open a different road's video.
 */
export function playableRouteId(routeId: string | null | undefined) {
  const id = (routeId ?? "").trim();
  if (!id || id === "direct") return "";
  if (getGlideRoute(id)) return id;
  const named = listGlideRoutes().find((route) => route.name.toLowerCase() === id.toLowerCase());
  return named?.routeId ?? "";
}

let activeRouteId: string | null = null;
let warmRouteId: string | null = null;
let activeLine: DriveLine | null = null;
let snapshot: DrivePreviewState = { active: null, warm: null, line: null };
const serverSnapshot: DrivePreviewState = { active: null, warm: null, line: null };
const listeners = new Set<DrivePreviewListener>();

function emit() {
  snapshot = { active: activeRouteId, warm: warmRouteId, line: activeLine };
  for (const listener of listeners) listener();
}

/** Warm tiles for this ride's line before Play is tapped. */
export function warmDrivePreview(routeId: string, line?: DriveLine | null) {
  const id = playableRouteId(routeId);
  const drawn = rideLine(line);
  if (!id || !drawn) return;
  if (warmRouteId === id && sameRideLine(activeLine, drawn)) return;
  warmRouteId = id;
  if (!activeRouteId) activeLine = drawn;
  emit();
}

/**
 * Play the line drawn for this booking.
 * A missing line must not fall through to the filmed path for a different trip.
 */
export function openDrivePreview(routeId: string, line?: DriveLine | null) {
  const id = playableRouteId(routeId);
  const drawn = rideLine(line);
  if (!id || !drawn) return;
  warmRouteId = id;
  activeRouteId = id;
  activeLine = drawn;
  emit();
}

export function closeDrivePreview() {
  if (activeRouteId == null) return;
  activeRouteId = null;
  activeLine = null;
  emit();
}

export function getDrivePreviewRouteId() {
  return activeRouteId;
}

export function getDrivePreviewWarmRouteId() {
  return warmRouteId;
}

export function getDrivePreviewState() {
  return snapshot;
}

export function getDrivePreviewServerState() {
  return serverSnapshot;
}

export function subscribeDrivePreview(listener: DrivePreviewListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
