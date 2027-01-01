import { TARGET_MIN } from './sim/dispatch';
import type { Call, CallStatus, Patient, State, TrafficMode, Triage, Vehicle, VehicleStatus } from './types';

export const clock = (ms: number) => new Date(ms).toLocaleTimeString('en-GB');
export const km = (n: number) => `${n.toFixed(1)} km`;
export const mins = (n: number) => (n < 1 ? 'under 1 min' : `${Math.round(n)} min`);
export const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export function duration(ms: number): string {
  const sec = Math.round(ms / 1000);
  return sec < 60 ? `${sec} s` : `${Math.floor(sec / 60)} min ${String(sec % 60).padStart(2, '0')} s`;
}

export const maskAadhaar = (digits: string) => `XXXX-XXXX-${digits.slice(-4)}`;
/** Digits only, or null unless there are exactly twelve. */
export function aadhaarDigits(raw: string): string | null {
  const digits = raw.replace(/[\s-]/g, '');
  return /^\d{12}$/.test(digits) ? digits : null;
}

export const TRIAGE_LABEL: Record<Triage, string> = { RED: 'Critical', ORANGE: 'Urgent', GREEN: 'Non-urgent' };
export const TRIAGE_COLOUR: Record<Triage, string> = { RED: '#b3261e', ORANGE: '#b85410', GREEN: '#1c6b43' };
export const MODE_LABEL: Record<TrafficMode, string> = { NORMAL: 'Normal', RUSH: 'Rush hour', LATE_NIGHT: 'Late night' };
export const VEHICLE_STATUS: Record<VehicleStatus, string> = {
  AVAILABLE: 'Available',
  ASSIGNED: 'Crew boarding',
  TO_SCENE: 'To patient',
  ON_SCENE: 'With patient',
  TO_HOSPITAL: 'To hospital',
  AT_HOSPITAL: 'At hospital',
  BREAKDOWN: 'Broken down',
  MAINTENANCE: 'In maintenance',
};
export const CALL_STATUS: Record<CallStatus, string> = {
  ASSIGNED: 'Crew boarding',
  TO_SCENE: 'To patient',
  ON_SCENE: 'With patient',
  TO_HOSPITAL: 'To hospital',
  AT_HOSPITAL: 'At hospital',
  CLOSED: 'Closed',
  HANDED_OFF: 'Sent to 108/112',
};
export const vehicleStatus = (v: Vehicle) => (v.status === 'AVAILABLE' && v.trip ? 'Available, returning' : VEHICLE_STATUS[v.status]);

/** Minutes until the call's vehicle reaches where it is going, or null if it is not travelling. */
export function etaMin(state: State, call: Call): number | null {
  const v = state.vehicles.find((x) => x.id === call.vehicleId);
  if (!v?.trip || v.callId !== call.id) return null;
  const since = call.failovers.at(-1)?.at ?? call.times.t1 ?? state.now;
  const boarding = v.status === 'ASSIGNED' ? Math.max(0, v.turnoutSec - (state.now - since) / 1000) / 60 : 0;
  return boarding + v.trip.route.min - v.trip.doneMin;
}

/** Minutes from the call to reaching the patient, measured once it has happened and predicted until then. */
export function arrival(state: State, call: Call): { min: number; target: number; done: boolean } | null {
  const target = TARGET_MIN[call.triage];
  if (call.times.t3) return { min: (call.times.t3 - call.times.t0) / 60_000, target, done: true };
  const eta = call.status === 'HANDED_OFF' ? null : etaMin(state, call);
  return eta === null ? null : { min: (state.now - call.times.t0) / 60_000 + eta, target, done: false };
}

/** How an arrival compares with its target, in words. */
export function against({ min, target, done }: { min: number; target: number; done: boolean }): { text: string; late: boolean } {
  const gap = min - target;
  // Compare what is shown: under half a minute either way reads as the target itself.
  if (Math.abs(gap) < 0.5) return { text: done ? 'on the target' : 'right on the target', late: false };
  return gap > 0 ? { text: `${mins(gap)} late`, late: true } : { text: `${mins(-gap)} to spare`, late: false };
}

export function uptime(state: State, v: Vehicle): number {
  const total = state.now - state.startedAt;
  if (total <= 0) return 100;
  return 100 * (1 - (v.downMs + (v.downSince ? state.now - v.downSince : 0)) / total);
}

export const patientLine = (p: Patient) => `${p.name}, ${p.age}, ${p.sex === 'M' ? 'male' : p.sex === 'F' ? 'female' : 'other'}`;
