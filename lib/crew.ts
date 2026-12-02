/** The only crew list. The demo roster, webhooks, and driver lookup all start here. */

export type CrewMember = {
  id: string;
  name: string;
  car: string;
  robotaxi?: boolean;
};

export const CREW: CrewMember[] = [
  { id: "alex", name: "Alex", car: "Model Y" },
  { id: "sam", name: "Sam", car: "Model 3" },
  { id: "priya", name: "Priya", car: "Model Y" },
  { id: "y14", name: "Robotaxi Y-14", car: "Model Y", robotaxi: true },
];

/** Presenter defaults. Runtime duty lives in the demo roster file. */
export const CREW_DEFAULT_DUTY: Record<string, "free" | "off"> = {
  alex: "free",
  sam: "free",
  priya: "off",
  y14: "free",
};
