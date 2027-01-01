import { nodeCount, nodePoint } from '../map/network';
import { describePlace } from '../data/places';
import type { CallInput } from '../sim/state';
import type { Call, State, Triage } from '../types';

export const PHONE = 'phone:';

/** What every phone may see: the fleet and the clock, without identity numbers or other calls. */
export type Shared = Pick<State, 'now' | 'mode' | 'settings' | 'vehicles' | 'drivers' | 'paramedics'>;

export function shareState(s: State): { shared: Shared; calls: Record<string, Call[]> } {
  const calls: Record<string, Call[]> = {};
  for (const c of s.calls) {
    // Newest first, and a phone only ever shows its latest call.
    if (c.callerId.startsWith(PHONE)) (calls[c.callerId.slice(PHONE.length)] ??= []).push(c);
  }
  for (const id of Object.keys(calls)) calls[id] = calls[id].slice(0, 1).map((c) => ({ ...c, vitals: [] }));
  return {
    shared: {
      now: s.now,
      mode: s.mode,
      settings: s.settings,
      vehicles: s.vehicles,
      drivers: s.drivers.map((d) => ({ ...d, aadhaar: '', licence: '' })),
      paramedics: s.paramedics.map((p) => ({ ...p, aadhaar: '', phone: '' })),
    },
    calls,
  };
}

const TRIAGE: Triage[] = ['RED', 'ORANGE', 'GREEN'];
const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Rebuilds a phone's request from scratch, so nothing unexpected reaches the simulation. */
export function readRequest(id: string, raw: unknown): CallInput | null {
  const input = record(raw);
  const patient = record(input.patient);
  const screening = record(input.screening);
  const node = input.node;
  const triage = TRIAGE.find((t) => t === input.triage);
  const complaint = text(input.complaint, 120);
  if (typeof node !== 'number' || !Number.isInteger(node) || node < 0 || node >= nodeCount || !triage || !complaint) return null;
  const age = Math.round(Number(patient.age));
  return {
    callerId: PHONE + id,
    node,
    place: describePlace(nodePoint(node)),
    triage,
    complaint,
    screening: { infant: screening.infant === true, childbirth: screening.childbirth === true, ventilator: screening.ventilator === true },
    patient: {
      name: text(patient.name, 40) || 'Phone guest',
      age: age >= 0 && age <= 120 ? age : 30,
      sex: 'Other',
      phone: 'Not given', aadhaar: '', abha: '', bloodGroup: 'Not known', allergies: '', insurer: '', policyNo: '', contact: '',
    },
  };
}
