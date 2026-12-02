import type { LatLng, PathSample } from "@/lib/route-path";

export type PanoStep = PathSample & { panoId: string };

type ImportLibrary = (name: string) => Promise<Record<string, unknown>>;

type StreetViewPanorama = {
  setPano: (id: string) => void;
  setPov: (pov: { heading: number; pitch: number }) => void;
  setOptions: (options: object) => void;
  setVisible?: (visible: boolean) => void;
  getStatus?: () => string;
  addListener?: (event: string, handler: () => void) => { remove: () => void };
};

type Map3D = HTMLElement & {
  mode?: string;
  center?: { lat: number; lng: number; altitude: number };
  heading?: number;
  tilt?: number;
  range?: number;
  roll?: number;
  defaultUIHidden?: boolean;
  flyCameraTo?: (options: {
    endCamera: {
      center: { lat: number; lng: number; altitude: number };
      range: number;
      tilt: number;
      heading: number;
      roll: number;
      altitudeMode: string;
    };
    durationMillis: number;
  }) => void;
  stopCameraAnimation?: () => void;
};

export type FlyoverCamera = {
  lat: number;
  lng: number;
  heading: number;
  range: number;
  tilt: number;
};

export type FlyoverRig = {
  look: (camera: FlyoverCamera, durationMillis: number) => void;
  /** Anchor a marker on a look point. Returns false when the 3D marker cannot be placed. */
  showLook: (point: { lat: number; lng: number } | null) => boolean;
  ready: Promise<void>;
  destroy: () => void;
};

export type StreetLayer = {
  show: (panoId: string, heading: number) => void;
  setHeading: (heading: number) => void;
  prefetch: (panoId: string) => void;
  destroy: () => void;
  onPainted?: (handler: () => void) => void;
};

// Look-at point sits just above the roadway. Range and tilt then place the
// camera itself low and behind it. Altitude is relative to the ground, not
// mean sea level: https://developers.google.com/maps/documentation/javascript/3d/altitude-modes
const LOOK_ALTITUDE_M = 16;
const MAP_READY_MS = 6000;

type MapsNamespace = {
  importLibrary?: ImportLibrary;
  __ib__?: () => void;
};

declare global {
  interface Window {
    google?: { maps?: MapsNamespace };
  }
}

let loader: Promise<ImportLibrary> | null = null;

export function googleMapsKey() {
  return process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ?? "";
}

export function streetViewThumb(stop: PathSample, key: string) {
  const params = new URLSearchParams({
    size: "640x360",
    location: `${stop.lat},${stop.lng}`,
    fov: "90",
    heading: String(Math.round(stop.heading)),
    pitch: "0",
    source: "outdoor",
    key,
  });
  return `https://maps.googleapis.com/maps/api/streetview?${params}`;
}

function installLoader(key: string): Promise<ImportLibrary> {
  const root = (window.google = window.google ?? {});
  const maps: MapsNamespace = (root.maps = root.maps ?? {});
  if (maps.importLibrary) return Promise.resolve(maps.importLibrary.bind(maps));

  const requested = new Set<string>();
  let pending: Promise<void> | null = null;

  const loadScript = () => {
    if (pending) return pending;
    pending = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      const search = new URLSearchParams();
      search.set("libraries", [...requested].join(","));
      search.set("key", key);
      // beta carries Map3DElement, Polyline3DElement, and flyCameraTo altitudeMode.
      // https://developers.google.com/maps/documentation/javascript/3d/get-started
      // https://developers.google.com/maps/documentation/javascript/reference/3d-map
      search.set("v", "beta");
      search.set("callback", "google.maps.__ib__");
      script.src = `https://maps.googleapis.com/maps/api/js?${search}`;
      script.async = true;
      const timeout = window.setTimeout(() => reject(new Error("Google Maps did not load")), 12000);
      maps.__ib__ = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      script.onerror = () => {
        window.clearTimeout(timeout);
        pending = null;
        reject(new Error("Google Maps did not load"));
      };
      document.head.appendChild(script);
    });
    return pending;
  };

  const wrapper: ImportLibrary = (name: string) => {
    requested.add(name);
    return loadScript().then(() => {
      const current = window.google?.maps?.importLibrary;
      if (!current || current === wrapper) throw new Error("Google Maps did not load");
      return current(name);
    });
  };
  maps.importLibrary = wrapper;

  return Promise.resolve(maps.importLibrary.bind(maps));
}

export function loadGoogleMaps(key: string) {
  if (typeof window === "undefined") return Promise.reject(new Error("Google Maps did not load"));
  if (!loader) {
    loader = installLoader(key).catch((error) => {
      loader = null;
      throw error;
    });
  }
  return loader;
}

function latLngOf(value: { lat?: (() => number) | number; lng?: (() => number) | number } | null | undefined): LatLng | null {
  if (!value) return null;
  const lat = typeof value.lat === "function" ? value.lat() : value.lat;
  const lng = typeof value.lng === "function" ? value.lng() : value.lng;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  return { lat, lng };
}

export async function collectPanoramas(samples: PathSample[], headingOf: (a: LatLng, b: LatLng) => number) {
  const street = await loadGoogleMaps(googleMapsKey()).then((importLibrary) => importLibrary("streetView"));
  const Service = street.StreetViewService as new () => {
    getPanorama: (
      request: { location: LatLng; radius: number; source: unknown },
      callback: (
        data: { location?: { pano?: string; latLng?: { lat: () => number; lng: () => number } } } | null,
        status: string,
      ) => void,
    ) => void;
  };
  const source = street.StreetViewSource as { OUTDOOR: unknown };
  const statusOk = (street.StreetViewStatus as { OK: string }).OK;
  if (!Service || !source || !statusOk) throw new Error("Google Maps did not load");
  const service = new Service();

  const hits: PanoStep[] = [];
  for (const sample of samples) {
    const hit = await new Promise<PanoStep | null>((resolve) => {
      service.getPanorama(
        { location: { lat: sample.lat, lng: sample.lng }, radius: 50, source: source.OUTDOOR },
        (data, status) => {
          if (status !== statusOk || !data?.location?.pano) {
            resolve(null);
            return;
          }
          const position = latLngOf(data.location.latLng) ?? sample;
          resolve({ ...sample, ...position, panoId: data.location.pano });
        },
      );
    });
    if (hit) hits.push(hit);
  }

  return hits.map((hit, index) => {
    const next = hits[index + 1] ?? hit;
    return { ...hit, heading: index < hits.length - 1 ? headingOf(hit, next) : hit.heading };
  });
}

export async function headingLibrary() {
  const geometry = await loadGoogleMaps(googleMapsKey()).then((importLibrary) => importLibrary("geometry"));
  const spherical = geometry.spherical as { computeHeading?: (a: LatLng, b: LatLng) => number } | undefined;
  if (!spherical?.computeHeading) return null;
  const compute = spherical.computeHeading;
  return (a: LatLng, b: LatLng) => compute(a, b);
}

export async function mountStreetLayer(container: HTMLElement): Promise<StreetLayer> {
  const street = await loadGoogleMaps(googleMapsKey()).then((importLibrary) => importLibrary("streetView"));
  const Panorama = street.StreetViewPanorama as new (element: HTMLElement, options: object) => StreetViewPanorama;
  if (!Panorama) throw new Error("Google Maps did not load");
  const panorama = new Panorama(container, {
    visible: true,
    addressControl: false,
    linksControl: false,
    panControl: false,
    zoomControl: false,
    fullscreenControl: false,
    enableCloseButton: false,
    motionTracking: false,
    clickToGo: false,
    scrollwheel: false,
    showRoadLabels: false,
    disableDefaultUI: true,
    pov: { heading: 0, pitch: 0 },
    zoom: 1,
  });
  panorama.setVisible?.(true);
  let painted: (() => void) | null = null;
  const statusListener = panorama.addListener?.("status_changed", () => {
    if (panorama.getStatus?.() === "OK") painted?.();
  });
  return {
    show(panoId, heading) {
      panorama.setVisible?.(true);
      panorama.setPano(panoId);
      panorama.setPov({ heading, pitch: 0 });
    },
    setHeading(heading) {
      panorama.setPov({ heading, pitch: 0 });
    },
    prefetch(panoId) {
      panorama.setPano(panoId);
    },
    onPainted(handler) {
      painted = handler;
      if (panorama.getStatus?.() === "OK") handler();
    },
    destroy() {
      statusListener?.remove();
      painted = null;
      panorama.setVisible?.(false);
      container.replaceChildren();
    },
  };
}

export async function flyoverAvailable() {
  try {
    const maps3d = await loadGoogleMaps(googleMapsKey()).then((importLibrary) => importLibrary("maps3d"));
    return Boolean(maps3d.Map3DElement);
  } catch {
    return false;
  }
}

function tokenColor(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

const GOLD_FALLBACK = "#C9A24A";

export async function mountFlyover(
  container: HTMLElement,
  coordinates: [number, number][],
  initial: FlyoverCamera,
  label: string,
  onFatal: () => void,
): Promise<FlyoverRig | null> {
  const maps3d = await loadGoogleMaps(googleMapsKey()).then((importLibrary) => importLibrary("maps3d"));
  const Element = maps3d.Map3DElement as (new (options?: object) => Map3D) | undefined;
  if (!Element) return null;
  const map = new Element({
    center: { lat: initial.lat, lng: initial.lng, altitude: LOOK_ALTITUDE_M },
    heading: initial.heading,
    tilt: initial.tilt,
    range: initial.range,
    roll: 0,
    mode: "HYBRID",
    defaultUIHidden: true,
    gestureHandling: "GREEDY",
    description: label,
  });
  map.mode = "HYBRID";
  map.defaultUIHidden = true;
  map.style.width = "100%";
  map.style.height = "100%";
  map.style.display = "block";
  container.replaceChildren(map);

  const Polyline = maps3d.Polyline3DElement as (new (options?: object) => HTMLElement) | undefined;
  if (Polyline && coordinates.length > 1) {
    try {
      const strokeColor = tokenColor("--color-gold") || tokenColor("--color-maize") || GOLD_FALLBACK;
      const line = new Polyline({
        // Polyline3DElement.path — https://developers.google.com/maps/documentation/javascript/3d/shapes-lines
        path: coordinates.map(([lat, lng]) => ({ lat, lng, altitude: 3 })),
        strokeWidth: 10,
        altitudeMode: "RELATIVE_TO_GROUND",
        drawsOccludedSegments: true,
        strokeColor: strokeColor || GOLD_FALLBACK,
      });
      map.append(line);
    } catch {
      // The chase camera still runs if the route line cannot be added.
    }
  }

  let settled = false;
  let readyTimer = 0;
  const ready = new Promise<void>((resolve) => {
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(readyTimer);
      resolve();
    };
    readyTimer = window.setTimeout(finish, MAP_READY_MS);
    map.addEventListener("gmp-steadychange", (event) => {
      const steady = (event as Event & { isSteady?: boolean }).isSteady;
      if (steady === false) return;
      finish();
    });
  });
  map.addEventListener("gmp-error", () => onFatal());

  let removed = false;
  const look = (camera: FlyoverCamera, durationMillis: number) => {
    if (removed) return;
    const endCamera = {
      center: { lat: camera.lat, lng: camera.lng, altitude: LOOK_ALTITUDE_M },
      range: camera.range,
      tilt: camera.tilt,
      heading: camera.heading,
      roll: 0,
      altitudeMode: "RELATIVE_TO_GROUND",
    };
    if (map.flyCameraTo) {
      // Short hops follow our Catmull-Rom samples. altitudeMode keeps the chase
      // cam above the terrain: https://developers.google.com/maps/documentation/javascript/3d/animate-camera
      map.flyCameraTo({ endCamera, durationMillis: Math.max(0, Math.round(durationMillis)) });
      return;
    }
    map.heading = camera.heading;
    map.tilt = camera.tilt;
    map.range = camera.range;
    map.center = endCamera.center;
  };

  look(initial, 0);

  // Marker3DElement.position is the tip. SVG must live in a <template> slot;
  // the marker rasterizes it, so the caption stays an HTML overlay.
  // https://developers.google.com/maps/documentation/javascript/3d/markers
  const Marker = maps3d.Marker3DElement as (new (options?: object) => HTMLElement & { position?: object }) | undefined;
  let lookMarker: (HTMLElement & { position?: object }) | null = null;
  const showLook = (point: { lat: number; lng: number } | null) => {
    if (removed) return false;
    if (!point || !Marker) {
      lookMarker?.remove();
      lookMarker = null;
      return false;
    }
    const position = { lat: point.lat, lng: point.lng, altitude: 0 };
    if (lookMarker) {
      lookMarker.position = position;
      return true;
    }
    try {
      const template = document.createElement("template");
      template.innerHTML =
        '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="52" viewBox="0 0 40 52"><path d="M20 50 7 24h8V2h10v22h8Z" fill="white" stroke="rgba(0,0,0,0.55)" stroke-width="2" stroke-linejoin="round"/></svg>';
      const marker = new Marker({
        position,
        altitudeMode: "CLAMP_TO_GROUND",
        sizePreserved: true,
        drawsWhenOccluded: true,
        collisionBehavior: "REQUIRED",
      });
      marker.append(template);
      map.append(marker);
      lookMarker = marker;
      return true;
    } catch {
      lookMarker?.remove();
      lookMarker = null;
      return false;
    }
  };

  return {
    look,
    showLook,
    ready,
    destroy() {
      if (removed) return;
      removed = true;
      lookMarker?.remove();
      map.stopCameraAnimation?.();
      map.remove();
    },
  };
}
