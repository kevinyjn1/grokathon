/** Leaflet teardown helpers for demo iframes and Strict Mode remounts. */

export type LeafletMapLike = {
  getContainer: () => HTMLElement;
  remove: () => void;
  whenReady: (fn: () => void) => unknown;
  invalidateSize?: (options?: { animate?: boolean }) => void;
  fitBounds?: (...args: never[]) => void;
  setView?: (...args: never[]) => void;
  panTo?: (...args: never[]) => void;
  flyTo?: (...args: never[]) => void;
  _loaded?: boolean;
};

export function isMapAlive(map: LeafletMapLike | null | undefined, mounted = true): map is LeafletMapLike {
  if (!mounted || !map) return false;
  try {
    const container = map.getContainer?.();
    if (!container || !container.isConnected) return false;
    if (map._loaded === false) return false;
    return true;
  } catch {
    return false;
  }
}

export function clearLeafletId(element: HTMLElement | null | undefined) {
  if (!element) return;
  const host = element as HTMLElement & { _leaflet_id?: number };
  if (host._leaflet_id != null) delete host._leaflet_id;
}

export function safeMapCall(
  map: LeafletMapLike | null | undefined,
  mounted: boolean,
  run: (map: LeafletMapLike) => void,
) {
  if (!isMapAlive(map, mounted)) return;
  try {
    map.whenReady(() => {
      if (!isMapAlive(map, mounted)) return;
      try {
        run(map);
      } catch {
        // Mid-teardown in demo iframes.
      }
    });
  } catch {
    // Map already removed.
  }
}
