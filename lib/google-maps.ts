import type { LatLng, PathSample } from "@/lib/route-path";

export type PanoStep = PathSample & { panoId: string };

type ImportLibrary = (name: string) => Promise<Record<string, unknown>>;

type StreetViewPanorama = {
  setPano: (id: string) => void;
  setPov: (pov: { heading: number; pitch: number }) => void;
  setOptions: (options: object) => void;
};

type Map3D = HTMLElement & {
  flyCameraTo?: (options: {
    endCamera: {
      center: { lat: number; lng: number; altitude: number };
      range: number;
      tilt: number;
      heading: number;
    };
    durationMillis: number;
  }) => void;
};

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
      search.set("v", "weekly");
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

export async function createStreetView(container: HTMLElement) {
  const street = await loadGoogleMaps(googleMapsKey()).then((importLibrary) => importLibrary("streetView"));
  const Panorama = street.StreetViewPanorama as new (element: HTMLElement, options: object) => StreetViewPanorama;
  if (!Panorama) throw new Error("Google Maps did not load");
  const panorama = new Panorama(container, {
    addressControl: false,
    linksControl: false,
    panControl: false,
    zoomControl: false,
    fullscreenControl: false,
    enableCloseButton: false,
    motionTracking: false,
    clickToGo: false,
    scrollwheel: false,
    pov: { heading: 0, pitch: 0 },
    zoom: 1,
  });
  return {
    show(step: PanoStep) {
      panorama.setPano(step.panoId);
      panorama.setPov({ heading: step.heading, pitch: 0 });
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

export async function createFlyover(container: HTMLElement, first: PathSample) {
  const maps3d = await loadGoogleMaps(googleMapsKey()).then((importLibrary) => importLibrary("maps3d"));
  const Element = maps3d.Map3DElement as (new (options?: object) => Map3D) | undefined;
  if (!Element) return null;
  const map = new Element({
    center: { lat: first.lat, lng: first.lng, altitude: 0 },
    heading: first.heading,
    tilt: 67.5,
    range: 280,
    mode: "SATELLITE",
  });
  map.style.width = "100%";
  map.style.height = "100%";
  map.style.display = "block";
  container.replaceChildren(map);
  return {
    fly(step: PathSample) {
      if (map.flyCameraTo) {
        map.flyCameraTo({
          endCamera: {
            center: { lat: step.lat, lng: step.lng, altitude: 40 },
            range: 280,
            tilt: 67.5,
            heading: step.heading,
          },
          durationMillis: 1500,
        });
        return;
      }
      map.setAttribute("center", `${step.lat}, ${step.lng}, 40`);
      map.setAttribute("heading", String(step.heading));
    },
    destroy() {
      map.remove();
    },
  };
}
