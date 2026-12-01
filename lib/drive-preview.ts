import { resolveScenicRouteId } from "@/lib/fleet-sim";
import { getGlideRoute, listGlideRoutes } from "@/lib/polyline";

type DrivePreviewListener = () => void;
type DrivePreviewState = { active: string | null; warm: string | null };

/** Map a ride id, a legacy sketch, or a road name onto one of the five filmed roads. */
export function playableRouteId(routeId: string | null | undefined) {
  const id = (routeId ?? "").trim();
  if (!id) return "";
  if (getGlideRoute(id)) return id;
  const named = listGlideRoutes().find((route) => route.name.toLowerCase() === id.toLowerCase());
  if (named) return named.routeId;
  const resolved = resolveScenicRouteId(id, id);
  return getGlideRoute(resolved) ? resolved : "";
}

let activeRouteId: string | null = null;
let warmRouteId: string | null = null;
let snapshot: DrivePreviewState = { active: null, warm: null };
const serverSnapshot: DrivePreviewState = { active: null, warm: null };
const listeners = new Set<DrivePreviewListener>();

function emit() {
  snapshot = { active: activeRouteId, warm: warmRouteId };
  for (const listener of listeners) listener();
}

/** Warm tiles / 3D bootstrap for a route before Play is tapped. */
export function warmDrivePreview(routeId: string) {
  const id = playableRouteId(routeId);
  if (!id) return;
  if (warmRouteId === id) return;
  warmRouteId = id;
  emit();
}

/** Single entry for every "Play the drive" control. */
export function openDrivePreview(routeId: string) {
  const id = playableRouteId(routeId);
  if (!id) return;
  warmRouteId = id;
  activeRouteId = id;
  emit();
}

export function closeDrivePreview() {
  if (activeRouteId == null) return;
  activeRouteId = null;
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
