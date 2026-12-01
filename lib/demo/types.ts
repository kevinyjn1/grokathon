export type DriverDuty = "free" | "busy" | "off";

export type DemoDriver = {
  id: string;
  name: string;
  car: string;
  duty: DriverDuty;
  robotaxi?: boolean;
};

export type StepState = "done" | "active" | "todo";

export type DemoWorkflowStep = {
  id: string;
  label: string;
  detail: string | null;
  state: StepState;
  at: string | null;
  scripted: boolean;
};

export type DemoWorkflow = {
  id: "intake" | "dispatch";
  title: string;
  steps: DemoWorkflowStep[];
};

export type RideStatusKey = "requested" | "assigned" | "on_way" | "riding" | "done";

export type DemoRideStatus = {
  key: RideStatusKey;
  label: string;
  state: StepState;
};

export type DemoState = {
  rideId: string | null;
  rideLabel: string | null;
  startedAt: string | null;
  elapsedMs: number;
  workflows: DemoWorkflow[];
  rideStatus: DemoRideStatus[];
  drivers: DemoDriver[];
  assignedDriverId: string | null;
  iframeBump: number;
};
