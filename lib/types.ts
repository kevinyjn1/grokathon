export type RideStatus = "talking" | "awaiting_road" | "filed" | "awaiting_driver" | "assigned" | "en_route" | "done";

export type DecisionSource = "grok" | "fallback";

export type DecisionMark = {
  source: DecisionSource;
  latencyMs: number | null;
};

export type Talk = "silence" | "if_they_start" | "chat";

export type RideType = "direct" | "scenic" | "reset";

export type RiderPersona = "prospective_student" | "current_student" | "visitor" | "local" | "family";

export type RideMessage = {
  from: "rider" | "grok";
  text: string;
};

export type RidePlan = {
  routeId: string;
  soundtrackId: string | null;
  soundtrackName: string | null;
  driverName: string | null;
  brief: string;
  pickupTime: string;
  /** Computed drive minutes from the driver's position to the pickup. Absent when it could not be computed. */
  pickupMinutes?: number | null;
  /** ISO time the drive minutes were computed. The countdown starts here. */
  pickupEtaAt?: string | null;
  /** Driver tapped Arrived at pickup. Shared with the rider sheet. */
  pickupArrived?: boolean;
  /** Driver tapped Start ride after arriving. Passenger trip is underway. */
  tripStarted?: boolean;
  /** ISO time when Start ride was tapped. Drives the 35s car ETA. */
  tripStartedAt?: string;
};

export type ScenicPhoto = {
  kind: "streetview" | "places" | "gradient";
  url?: string;
  from: string;
  to: string;
};

export type ScenicStop = {
  id: string;
  name: string;
  short: string;
  lat: number;
  lng: number;
  tags: string[];
  blurb: string;
  photo: ScenicPhoto;
};

export type ScenicPrompt = { label: string; text: string };

export type ScenicPlan = {
  title: string;
  destinationName: string | null;
  pickupName: string | null;
  stops: ScenicStop[];
  routeId: string | null;
  polyline: [number, number][] | null;
  geometry: "curated" | "routes-api" | null;
  directMinutes: number | null;
  scenicMinutes: number | null;
  deltaMinutes: number | null;
  changeLine: string | null;
  prompts: ScenicPrompt[];
  tags: string[];
  avoid: string[];
  targetMinutes: number | null;
  quiet: boolean;
};

export type RideSuggestion = {
  id: string;
  text: string;
  status: "open" | "accepted";
  createdAt: string;
};

export type Ride = {
  rideId: string;
  status: RideStatus;
  pickup: string | null;
  destination: string | null;
  mood: string | null;
  talk: Talk | null;
  extraMinutes: number | null;
  rideType: RideType | null;
  urgent: boolean;
  fare: string | null;
  accepted: boolean;
  messages: RideMessage[];
  plan: RidePlan | null;
  scenic: ScenicPlan | null;
  suggestions: RideSuggestion[];
  story: string | null;
  riderId: string | null;
  persona: RiderPersona | null;
  major: string | null;
  occasion: string | null;
  /** Route ids offered to Intake for this ride. */
  offeredRouteIds: string[];
  decision: {
    road: DecisionMark | null;
    dispatch: DecisionMark | null;
  };
  updatedAt: string;
};

export type StoredRide = Ride & {
  createdAt: string;
  updatedAt: string;
};

export type RouteRecord = {
  routeId: string;
  name: string;
  destination: string;
  extraMinutes: number;
  moods: string[];
  legs: string[];
  coordinates: [number, number][];
  direct: boolean;
  /** True only when coordinates are a road-following trace safe to draw. */
  road?: boolean;
};

export type Soundtrack = {
  soundtrackId: string;
  name: string;
  moods: string[];
};

export type DriverProfile = {
  name: string;
  car: string;
};

export type ActivityItem = {
  id: number;
  kind: "webhook" | "agent" | "driver" | "system";
  title: string;
  rideId: string | null;
  createdAt: string;
};

export type OpsCallback = {
  id: number;
  title: string;
  createdAt: string;
  latencyMs: number;
};

export type OpsEvent = {
  id: number;
  kind: ActivityItem["kind"];
  title: string;
  rideId: string | null;
  createdAt: string;
  workflow: "Intake" | "Dispatch" | "Driver" | "Board";
  direction: "out" | "in" | "board";
  summary: string;
  statusCode: number | null;
  signed: boolean | null;
  callback: OpsCallback | null;
};

export type OpsWaiting = {
  rideId: string;
  destination: string | null;
  since: string;
};

export type Filing = {
  pickup: string;
  destination: string;
  mood: string | null;
  talk: Talk;
  extraMinutes: 0 | 8 | 15;
  rideType: RideType;
  urgent: boolean;
  fare: string;
  persona?: RiderPersona | null;
  major?: string | null;
  occasion?: string | null;
};
