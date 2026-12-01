export type RideStatus = "talking" | "filed" | "assigned" | "en_route" | "done";

export type Talk = "silence" | "if_they_start" | "chat";

export type RideType = "direct" | "scenic" | "reset";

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

export type Filing = {
  pickup: string;
  destination: string;
  mood: string | null;
  talk: Talk;
  extraMinutes: 0 | 8 | 15;
  rideType: RideType;
  urgent: boolean;
  fare: string;
};
