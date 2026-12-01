type DrivePreviewListener = (routeId: string | null) => void;

let activeRouteId: string | null = null;
const listeners = new Set<DrivePreviewListener>();

function emit() {
  for (const listener of listeners) listener(activeRouteId);
}

/** Single entry for every "Play the drive" control. */
export function openDrivePreview(routeId: string) {
  const id = routeId.trim();
  if (!id) return;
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

export function subscribeDrivePreview(listener: DrivePreviewListener) {
  listeners.add(listener);
  listener(activeRouteId);
  return () => {
    listeners.delete(listener);
  };
}
