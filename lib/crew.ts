/** The only crew list. The demo roster, webhooks, and driver lookup all start here. */

export type CrewMember = {
  id: string;
  name: string;
  car: string;
  /** Where this driver is parked when a ride is offered. */
  lat: number;
  lng: number;
  robotaxi?: boolean;
};

export const CREW: CrewMember[] = [
  { id: "alex", name: "Alex", car: "Model Y", lat: 42.242, lng: -83.768 },
  { id: "sam", name: "Sam", car: "Model 3", lat: 42.298, lng: -83.714 },
  { id: "priya", name: "Priya", car: "Model Y", lat: 42.2868, lng: -83.7512 },
  { id: "y14", name: "Robotaxi Y-14", car: "Model Y", lat: 42.255, lng: -83.805, robotaxi: true },
];

export function crewHome(name: string | null | undefined) {
  if (!name) return null;
  const member = CREW.find((driver) => driver.name === name);
  if (!member) return null;
  return { lat: member.lat, lng: member.lng };
}

/** Presenter defaults. Runtime duty lives in the demo roster file. */
export const CREW_DEFAULT_DUTY: Record<string, "free" | "off"> = {
  alex: "free",
  sam: "free",
  priya: "off",
  y14: "free",
};
