export type Role = 'ADMIN' | 'CALLER' | 'DRIVER' | 'PARAMEDIC' | 'EMERGENCY_DEPT' | 'PARTNER';
export type Triage = 'RED' | 'ORANGE' | 'GREEN';
export type TrafficMode = 'NORMAL' | 'RUSH' | 'LATE_NIGHT';
export type VehicleType = 'ALS' | 'BLS' | 'BIKE';
export type Ownership = 'PES' | 'PARTNER';
export type Plan = 'A' | 'B';

export interface Account {
  id: string;
  name: string;
  role: Role;
  title: string;
  vehicleId?: string;
  paramedicId?: string;
  partner?: string;
}

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Place extends LatLng {
  id: string;
  name: string;
  staging?: boolean;
}

export interface Hotspot extends LatLng {
  id: string;
  name: string;
  activeIn: TrafficMode[];
  reason: string;
}

/** A path through the road graph. `at[i]` is minutes from the start to `nodes[i]`. */
export interface Route {
  nodes: number[];
  edges: number[];
  at: number[];
  km: number;
  min: number;
  delayMin: number;
  narrowKm: number;
  hotspots: string[];
  via: string[];
}

export interface Trip {
  route: Route;
  doneMin: number;
}

export type VehicleStatus =
  | 'AVAILABLE'
  | 'ASSIGNED'
  | 'TO_SCENE'
  | 'ON_SCENE'
  | 'TO_HOSPITAL'
  | 'AT_HOSPITAL'
  | 'BREAKDOWN'
  | 'MAINTENANCE';

export interface Vehicle {
  id: string;
  callSign: string;
  plate: string;
  type: VehicleType;
  ownership: Ownership;
  partner?: string;
  /** Reserve units are only sent when no primary unit scores better. */
  reserve: boolean;
  status: VehicleStatus;
  /** Last junction the vehicle stopped at. While `trip` is set, use `currentNode()`. */
  node: number;
  home: string;
  trip: Trip | null;
  driverId: string | null;
  paramedicId: string | null;
  /** Simulated delay between assignment and wheels moving. */
  turnoutSec: number;
  gpsOn: boolean;
  equipmentOk: boolean;
  serviceDueKm: number;
  downSince: number | null;
  downMs: number;
  callId: string | null;
}

export interface Driver {
  id: string;
  name: string;
  phone: string;
  licence: string;
  aadhaar: string;
  ownership: Ownership;
  partner?: string;
  payDue: boolean;
}

export type Certification = 'EMT-B' | 'EMT-P' | 'BSc EMS' | 'Trauma';

export interface Paramedic {
  id: string;
  name: string;
  phone: string;
  certification: Certification;
  aadhaar: string;
  ridesBike: boolean;
  ownership: Ownership;
  partner?: string;
  onDuty: boolean;
  payDue: boolean;
}

export interface Patient {
  name: string;
  age: number;
  sex: 'M' | 'F' | 'Other';
  phone: string;
  /** Always masked before it reaches state. */
  aadhaar: string;
  abha: string;
  bloodGroup: string;
  allergies: string;
  insurer: string;
  policyNo: string;
  contact: string;
}

export interface Screening {
  infant: boolean;
  childbirth: boolean;
  ventilator: boolean;
}

export interface Vitals {
  at: number;
  heartRate: number;
  spo2: number;
  systolic: number;
  diastolic: number;
  respRate: number;
}

/** Milliseconds on the simulation clock. Each is written when the event happens. */
export interface Times {
  t0: number;
  t1?: number;
  t2?: number;
  t3?: number;
  t4?: number;
  t5?: number;
}

export interface Readiness {
  bed: boolean;
  team: boolean;
  blood: boolean;
  specialist: boolean;
}

export interface Failover {
  at: number;
  from: string;
  to: string | null;
  reason: string;
}

export type HandoffCode = 'infant' | 'childbirth' | 'ventilator' | 'outside' | 'busy' | 'slow';

export type CallStatus =
  | 'ASSIGNED'
  | 'TO_SCENE'
  | 'ON_SCENE'
  | 'TO_HOSPITAL'
  | 'AT_HOSPITAL'
  | 'CLOSED'
  | 'HANDED_OFF';

export interface Call {
  id: string;
  callerId: string;
  patient: Patient;
  triage: Triage;
  complaint: string;
  node: number;
  place: string;
  zoneKm: number;
  status: CallStatus;
  vehicleId: string | null;
  bikeId: string | null;
  bikeArrivedAt: number | null;
  plan: Plan;
  routes: Record<Plan, Route> | null;
  /** Arrival time promised at assignment; used to detect delay. */
  promisedAt: number | null;
  times: Times;
  vitals: Vitals[];
  readiness: Readiness;
  alertedAt: number | null;
  handoffReason?: string;
  handoffCode?: HandoffCode;
  /** Set on calls that belong to one multi-casualty incident. */
  incident?: string;
  failovers: Failover[];
}

export interface LogEntry {
  id: number;
  at: number;
  actor: string;
  text: string;
  level: 'info' | 'warn' | 'alert';
  prev: string;
  sum: string;
}

export interface Penalty {
  at: number;
  vehicleId: string;
  reason: string;
  rupees: number;
}

export interface Settings {
  etaWeight: number;
  distanceWeight: number;
  delayWeight: number;
  alsBonus: number;
  peakSeverity: number;
  radiusKm: number;
  maxPrimary: number;
}

export interface State {
  now: number;
  startedAt: number;
  seq: number;
  mode: TrafficMode;
  settings: Settings;
  vehicles: Vehicle[];
  drivers: Driver[];
  paramedics: Paramedic[];
  calls: Call[];
  penalties: Penalty[];
  log: LogEntry[];
  notice: { id: number; text: string; level: 'info' | 'warn' | 'alert' } | null;
}
