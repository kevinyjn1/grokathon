export type RideStatus =
  | "requested"
  | "confirmed"
  | "en_route"
  | "completed"
  | "cancelled"
  | "needs_reassignment";

export type Waypoint = {
  lat: number;
  lng: number;
  instruction: string;
};

export type ScenicRoute = {
  id: string;
  name: string;
  area: string;
  tagline: string;
  description: string;
  mapNote: string;
  minutes: number;
  priceCents: number;
  featured: boolean;
  badge?: string;
  vibe: string;
  pickupHint: string;
  scenic: [number, number][];
  fast: [number, number][];
  scenicMiles: number;
  fastMiles: number;
  waypoints: Waypoint[];
};

export type Driver = {
  id: string;
  name: string;
  phone: string;
  car: string;
  color: string;
  plate: string;
  seats: number;
  rating: number;
  payoutCents: number;
  activeRides: number;
  onRide: boolean;
};

export type DriverPublic = Omit<Driver, "phone" | "payoutCents" | "activeRides" | "onRide">;

export type RideMessage = {
  id: number;
  body: string;
  author: "grok" | "driver" | "system";
  createdAt: string;
};

export type Ride = {
  id: string;
  customerName: string;
  phone: string | null;
  email: string | null;
  pickupAddress: string;
  routeId: string;
  routeName: string;
  scheduledAt: string;
  partySize: number;
  notes: string | null;
  vibe: string | null;
  mood: string | null;
  persona: string | null;
  personaDetail: string | null;
  interests: string | null;
  playlist: { name: string; note: string; tracks: { title: string; artist: string; href: string }[] } | null;
  narration: { waypointId: string; title: string; lat: number; lng: number; text: string; tip: string }[] | null;
  riderBrief: { mood: string; persona: string; headline: string; interests: string[]; talkingPoints: string[] } | null;
  narrationIndex: number;
  followUps: string[] | null;
  status: RideStatus;
  driverId: string | null;
  driver: DriverPublic | null;
  pickupTime: string | null;
  priceCents: number;
  dispatchNote: string | null;
  cancelReason: string | null;
  payoutCents: number | null;
  rating: number | null;
  reviewComment: string | null;
  createdAt: string;
  updatedAt: string;
  messages: RideMessage[];
};

export type ActivityItem = {
  id: number;
  kind: "webhook" | "agent" | "driver" | "system";
  title: string;
  detail: unknown;
  rideId: string | null;
  createdAt: string;
};

export type MapLandmark = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  tip?: string;
};

export type MapProps = {
  scenic: [number, number][];
  fast: [number, number][];
  waypoints?: Waypoint[];
  landmarks?: MapLandmark[];
  activeId?: string | null;
  focus?: { lat: number; lng: number } | null;
  hud?: { kicker: string; title: string } | null;
  interactive?: boolean;
  className?: string;
  showWaypoints?: boolean;
};
