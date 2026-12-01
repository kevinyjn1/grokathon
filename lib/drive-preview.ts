type DrivePreviewListener = () => void;

let activeRouteId: string | null = null;
let warmRouteId: string | null = null;
const listeners = new Set<DrivePreviewListener>();

function emit() {
  for (const listener of listeners) listener();
}

/** Warm tiles / 3D bootstrap for a route before Play is tapped. */
export function warmDrivePreview(routeId: string) {
  const id = routeId.trim();
  if (!id) return;
  if (warmRouteId === id) return;
  warmRouteId = id;
  emit();
}

/** Single entry for every "Play the drive" control. */
export function openDrivePreview(routeId: string) {
  const id = routeId.trim();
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
  return { active: activeRouteId, warm: warmRouteId };
}

export function subscribeDrivePreview(listener: DrivePreviewListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
