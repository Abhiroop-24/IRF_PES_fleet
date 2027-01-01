import { HOSPITAL, placeById } from '../data/places';
import { TRIAGE_LABEL } from '../format';
import { nearestNode, planRoutes } from '../map/network';
import type {
  Call, Driver, HandoffCode, Ownership, Paramedic, Patient, Plan, Readiness, Screening, Settings,
  State, TrafficMode, Triage, Vehicle, VehicleType, Vitals,
} from '../types';
import {
  blockedReason, currentNode, exclusionReason, HANDOVER_MIN, preferredPlan, rankVehicles, SCENE_MIN,
  SERVICE_MARGIN_KM, TARGET_MIN, zoneKm,
} from './dispatch';
import { addEntry } from './log';

/** A call running this far behind its promised arrival is offered to another unit. */
export const DELAY_LIMIT_MIN = 5;
/** Deductions quoted in the North India review (NHM 2026 framework). */
export const LATE_RUPEES_PER_MIN = 20;
export const GPS_LOSS_RUPEES = 25000;

const VITALS_EVERY_MS = 10_000;
const VITALS_KEPT = 60;
const LOG_KEPT = 400;
const MINUTE = 60_000;

export const HOSPITAL_NODE = nearestNode(HOSPITAL);

export interface CallInput {
  callerId: string;
  patient: Patient;
  triage: Triage;
  complaint: string;
  node: number;
  place: string;
  screening: Screening;
  incident?: string;
}
export interface VehicleInput {
  callSign: string;
  plate: string;
  type: VehicleType;
  ownership: Ownership;
  partner?: string;
  home: string;
  driverId: string | null;
  paramedicId: string | null;
}
export type DriverInput = Omit<Driver, 'id' | 'payDue'>;
export type ParamedicInput = Omit<Paramedic, 'id' | 'payDue' | 'onDuty'>;

export type Action = { actor: string } & (
  | { type: 'tick'; ms: number }
  | { type: 'createCall'; input: CallInput }
  | { type: 'choosePlan'; callId: string; plan: Plan }
  | { type: 'leaveScene'; callId: string }
  | { type: 'confirmHandover'; callId: string }
  | { type: 'setTriage'; callId: string; triage: Triage }
  | { type: 'setReadiness'; callId: string; patch: Partial<Readiness> }
  | { type: 'breakdown'; vehicleId: string; reason: string }
  | { type: 'repair'; vehicleId: string }
  | { type: 'toggleMaintenance'; vehicleId: string }
  | { type: 'toggleGps'; vehicleId: string }
  | { type: 'toggleDuty'; paramedicId: string }
  | { type: 'setMode'; mode: TrafficMode }
  | { type: 'setSettings'; settings: Settings }
  | { type: 'addVehicle'; input: VehicleInput }
  | { type: 'addDriver'; input: DriverInput }
  | { type: 'addParamedic'; input: ParamedicInput }
  | { type: 'setHomes'; homes: Record<string, string> }
  | { type: 'crash'; place: string }
  | { type: 'dismissNotice' }
  | { type: 'reset'; state: State }
);

type Level = 'info' | 'warn' | 'alert';
const MODE_LABEL: Record<TrafficMode, string> = { NORMAL: 'normal', RUSH: 'rush hour', LATE_NIGHT: 'late night' };

// --- small immutable helpers ---

const patch = <T extends { id: string }>(list: T[], id: string | null, change: Partial<T> | ((x: T) => Partial<T>)) =>
  list.map((x) => (x.id === id ? { ...x, ...(typeof change === 'function' ? change(x) : change) } : x));

const setVehicle = (s: State, id: string | null, change: Partial<Vehicle> | ((v: Vehicle) => Partial<Vehicle>)): State => ({
  ...s,
  vehicles: patch(s.vehicles, id, change),
});
const setCall = (s: State, id: string, change: Partial<Call> | ((c: Call) => Partial<Call>)): State => ({
  ...s,
  calls: patch(s.calls, id, change),
});

function log(s: State, actor: string, text: string, level: Level = 'info'): State {
  const seq = s.seq + 1;
  // Trimming would break the chain's start, so the log simply stops growing in very long demos.
  if (s.log.length >= LOG_KEPT) return { ...s, seq };
  return { ...s, seq, log: addEntry(s.log, { id: seq, at: s.now, actor, text, level }) };
}
const notify = (s: State, text: string, level: Level = 'info'): State => ({
  ...s,
  seq: s.seq + 1,
  notice: { id: s.seq + 1, text, level },
});
const report = (s: State, actor: string, text: string, level: Level = 'info') => notify(log(s, actor, text, level), text, level);

const vehicleOf = (s: State, id: string | null) => s.vehicles.find((v) => v.id === id);
const callOf = (s: State, id: string) => s.calls.find((c) => c.id === id);
export const isOpen = (c: Call) => c.status !== 'CLOSED' && c.status !== 'HANDED_OFF';

// --- vehicle movement ---

/** Frees a vehicle and starts it back towards its staging point. */
function release(s: State, id: string | null): State {
  const v = vehicleOf(s, id);
  if (!v) return s;
  const node = currentNode(v);
  if (v.serviceDueKm < SERVICE_MARGIN_KM) {
    return log(
      setVehicle(s, id, { status: 'MAINTENANCE', node, trip: null, callId: null, downSince: s.now }),
      'System',
      `${v.callSign} removed from the pool: service due in ${Math.round(v.serviceDueKm)} km.`,
      'warn',
    );
  }
  const home = nearestNode(placeById(v.home));
  const trip = home === node ? null : { route: planRoutes(node, home, s.mode, s.settings, v.type).A, doneMin: 0 };
  return setVehicle(s, id, { status: 'AVAILABLE', node, trip, callId: null });
}

function arrive(s: State, v: Vehicle): State {
  const route = v.trip!.route;
  const node = route.nodes[route.nodes.length - 1];
  s = setVehicle(s, v.id, { node, trip: null, serviceDueKm: v.serviceDueKm - route.km });
  const call = v.callId ? callOf(s, v.callId) : undefined;
  if (!call) return s;

  if (v.type === 'BIKE') {
    s = setVehicle(s, v.id, { status: 'ON_SCENE' });
    s = setCall(s, call.id, { bikeArrivedAt: s.now });
    return log(s, 'GPS', `${call.id}: bike responder ${v.callSign} on scene.`);
  }
  if (v.status === 'TO_SCENE') {
    const t3 = call.times.t3 ?? s.now;
    s = setVehicle(s, v.id, { status: 'ON_SCENE' });
    s = setCall(s, call.id, { status: 'ON_SCENE', times: { ...call.times, t3 } });
    s = log(s, 'GPS', `${call.id}: ${v.callSign} on scene (T3).`);
    // A replacement unit answers only for the time since it was given the call.
    const since = call.failovers.at(-1)?.at ?? call.times.t0;
    const lateMin = Math.floor((s.now - since) / MINUTE - TARGET_MIN[call.triage]);
    if (v.ownership === 'PARTNER' && call.times.t3 === undefined && lateMin > 0) {
      const rupees = lateMin * LATE_RUPEES_PER_MIN;
      s = { ...s, penalties: [...s.penalties, { at: s.now, vehicleId: v.id, reason: `${call.id}: ${lateMin} min late`, rupees }] };
    }
    return s;
  }
  if (v.status === 'TO_HOSPITAL') {
    s = setVehicle(s, v.id, { status: 'AT_HOSPITAL' });
    s = setCall(s, call.id, { status: 'AT_HOSPITAL', times: { ...call.times, t4: s.now } });
    return log(s, 'GPS', `${call.id}: ${v.callSign} at the hospital (T4). Waiting for handover.`);
  }
  return s;
}

function nextVitals(call: Call, now: number): Vitals {
  // Simulated monitor: drifts around a level set by the priority.
  const base = { RED: [118, 91, 146, 24], ORANGE: [98, 95, 132, 20], GREEN: [80, 98, 122, 16] }[call.triage];
  const n = call.vitals.length + Number(call.id.replace(/\D/g, ''));
  const wave = (i: number, span: number) => Math.round(base[i] + span * (Math.sin(n * (0.7 + i * 0.23)) + Math.sin(n * 0.31 + i)) * 0.5);
  const systolic = wave(2, 6);
  return { at: now, heartRate: wave(0, 7), spo2: Math.min(100, wave(1, 2)), systolic, diastolic: Math.round(systolic * 0.64), respRate: wave(3, 3) };
}

function tick(s: State, ms: number): State {
  s = { ...s, now: s.now + ms };
  for (const before of s.vehicles) {
    if (before.status === 'ASSIGNED') {
      const call = before.callId ? callOf(s, before.callId) : undefined;
      if (!call) continue;
      const since = call.failovers.at(-1)?.at ?? call.times.t1!;
      if (s.now - since < before.turnoutSec * 1000) continue;
      s = setVehicle(s, before.id, { status: 'TO_SCENE' });
      if (before.type !== 'BIKE') {
        s = setCall(s, call.id, { status: 'TO_SCENE', times: { ...call.times, t2: call.times.t2 ?? s.now } });
        s = log(s, 'GPS', `${call.id}: ${before.callSign} moving${call.times.t2 ? '' : ' (T2)'}.`);
      }
      continue;
    }
    if (!before.trip) continue;
    const doneMin = before.trip.doneMin + ms / MINUTE;
    const moved = { ...before, trip: { ...before.trip, doneMin } };
    s = setVehicle(s, before.id, { trip: moved.trip });
    if (doneMin >= before.trip.route.min) s = arrive(s, moved);
  }
  // If nobody presses the crew's buttons the call still moves on. Otherwise every
  // ambulance ends up waiting with a patient and new callers are refused.
  for (const c of s.calls) {
    if (c.status === 'ON_SCENE' && s.now - c.times.t3! >= SCENE_MIN * MINUTE) {
      s = reducer(s, { type: 'leaveScene', actor: 'Crew (automatic)', callId: c.id });
    } else if (c.status === 'AT_HOSPITAL' && s.now - c.times.t4! >= HANDOVER_MIN * MINUTE) {
      s = reducer(s, { type: 'confirmHandover', actor: 'Hospital (automatic)', callId: c.id });
    }
  }
  for (const c of s.calls) {
    const attended = c.status === 'ON_SCENE' || c.status === 'TO_HOSPITAL' || c.status === 'AT_HOSPITAL' || (isOpen(c) && c.bikeArrivedAt);
    if (attended && s.now - (c.vitals.at(-1)?.at ?? 0) >= VITALS_EVERY_MS) {
      s = setCall(s, c.id, { vitals: [...c.vitals, nextVitals(c, s.now)].slice(-VITALS_KEPT) });
    }
  }
  return s;
}

// --- calls ---

function handOff(s: State, callId: string, code: HandoffCode, reason: string): State {
  const call = callOf(s, callId)!;
  s = setCall(s, callId, { status: 'HANDED_OFF', handoffReason: reason, handoffCode: code, vehicleId: null, bikeId: null, routes: null });
  if (call.bikeId) s = release(s, call.bikeId);
  return report(s, 'Dispatcher', `${callId} handed to 108/112. ${reason}`, 'warn');
}

function createCall(s: State, input: CallInput): State {
  const id = `C-${String(s.calls.length + 1).padStart(3, '0')}`;
  const km = zoneKm(input.node);
  const call: Call = {
    id,
    callerId: input.callerId,
    patient: input.patient,
    triage: input.triage,
    complaint: input.complaint,
    node: input.node,
    place: input.place,
    zoneKm: km,
    status: 'ASSIGNED',
    vehicleId: null,
    bikeId: null,
    bikeArrivedAt: null,
    plan: 'A',
    routes: null,
    promisedAt: null,
    times: { t0: s.now },
    vitals: [],
    readiness: { bed: false, team: false, blood: false, specialist: false },
    alertedAt: null,
    failovers: [],
    ...(input.incident && { incident: input.incident }),
  };
  s = { ...s, calls: [call, ...s.calls] };
  s = log(s, 'Dispatcher', `${id} received: ${TRIAGE_LABEL[input.triage].toLowerCase()}, at ${input.place}, ${km.toFixed(1)} km from the hospital.`);

  const excluded = exclusionReason(input.screening);
  if (excluded) {
    const code = input.screening.infant ? 'infant' : input.screening.childbirth ? 'childbirth' : 'ventilator';
    return handOff(s, id, code, excluded);
  }
  if (km > s.settings.radiusKm) {
    return handOff(s, id, 'outside', `Pickup is ${km.toFixed(1)} km away, outside the ${s.settings.radiusKm} km service zone.`);
  }
  const ready = rankVehicles(s, input.node, input.triage).filter((c) => !c.blocked);
  if (!ready.length) return handOff(s, id, 'busy', 'No PES unit is free.');
  const target = TARGET_MIN[input.triage];
  const soonest = ready.reduce((a, b) => (b.arrivalMin < a.arrivalMin ? b : a));
  // If none can make the target the quickest still goes: late help beats none.
  const best = ready.find((c) => c.arrivalMin <= target) ?? soonest;
  s = setVehicle(s, best.vehicle.id, (v) => ({
    status: 'ASSIGNED', callId: id, node: currentNode(v), trip: { route: best.routes[best.plan], doneMin: 0 },
  }));
  s = setCall(s, id, {
    vehicleId: best.vehicle.id,
    plan: best.plan,
    routes: best.routes,
    promisedAt: s.now + best.arrivalMin * MINUTE,
    times: { ...call.times, t1: s.now },
    alertedAt: s.now,
  });
  s = report(s, 'Dispatcher', `${id}: ${best.vehicle.callSign} assigned, about ${Math.ceil(best.arrivalMin)} min away${best.arrivalMin > target ? `, past the ${target} min target` : ''}.`);
  s = log(s, 'Dispatcher', `${id}: emergency department alerted.`);

  // Congested roads: send a bike ahead if it gets there first.
  const bike = s.mode !== 'NORMAL' && s.vehicles.find((v) => v.type === 'BIKE' && !blockedReason(s, v));
  if (bike) {
    const route = planRoutes(currentNode(bike), input.node, s.mode, s.settings, 'BIKE').A;
    const min = route.min + bike.turnoutSec / 60;
    if (min < best.arrivalMin) {
      s = setVehicle(s, bike.id, { status: 'ASSIGNED', callId: id, node: currentNode(bike), trip: { route, doneMin: 0 } });
      s = setCall(s, id, { bikeId: bike.id });
      s = log(s, 'Dispatcher', `${id}: bike responder ${bike.callSign} sent ahead, about ${Math.ceil(min)} min away.`);
    }
  }
  return s;
}

// Made-up patients for the crash button, in the order they might be found.
const CASUALTIES: [Triage, string, number, Patient['sex']][] = [
  ['GREEN', 'Cuts and bruises, walking', 27, 'F'],
  ['RED', 'Trapped leg, heavy bleeding', 34, 'M'],
  ['ORANGE', 'Broken arm, head knock, awake', 45, 'F'],
  ['RED', 'Chest injury, struggling to breathe', 52, 'M'],
  ['GREEN', 'Sprained wrist', 19, 'M'],
  ['ORANGE', 'Suspected broken hip', 61, 'F'],
];
const URGENCY: Record<Triage, number> = { RED: 0, ORANGE: 1, GREEN: 2 };

/** Several patients at one place. The most urgent get first choice of the free vehicles. */
function crash(s: State, actor: string, placeId: string): State {
  const place = placeById(placeId);
  const incident = `I-${new Set(s.calls.flatMap((c) => c.incident ?? [])).size + 1}`;
  s = log(s, actor, `${incident}: bus and car collision at ${place.name}, ${CASUALTIES.length} patients.`, 'alert');
  const node = nearestNode(place);
  const queue = CASUALTIES.map((c, i) => ({ c, i })).sort((a, b) => URGENCY[a.c[0]] - URGENCY[b.c[0]]);
  for (const { c: [triage, complaint, age, sex], i } of queue) {
    s = createCall(s, {
      callerId: incident, incident, triage, complaint, node, place: place.name,
      screening: { infant: false, childbirth: false, ventilator: false },
      patient: {
        name: `Crash patient ${i + 1}`, age, sex, phone: 'Not known', aadhaar: '', abha: '',
        bloodGroup: 'Not known', allergies: '', insurer: '', policyNo: '', contact: '',
      },
    });
  }
  const sent = s.calls.filter((c) => c.incident === incident && c.vehicleId).length;
  return report(
    s, 'Dispatcher',
    `${incident}: ${sent} of ${CASUALTIES.length} patients get a PES ambulance, most urgent first. ${CASUALTIES.length - sent} handed to 108/112.`,
    'alert',
  );
}

/** Recomputes both plans from where the vehicle is now and puts it on `plan`. */
function reroute(s: State, call: Call, plan: Plan): State {
  const v = vehicleOf(s, call.vehicleId);
  if (!v?.trip) return s;
  const from = currentNode(v);
  const to = call.status === 'TO_HOSPITAL' ? HOSPITAL_NODE : call.node;
  const routes = planRoutes(from, to, s.mode, s.settings, v.type);
  s = setVehicle(s, v.id, { node: from, trip: { route: routes[plan], doneMin: 0 } });
  return setCall(s, call.id, { plan, routes });
}

/** Sends the quickest free unit to a call whose vehicle has failed or is too late. */
function reassign(s: State, callId: string, from: Vehicle, reason: string): State {
  const call = callOf(s, callId)!;
  const next = rankVehicles(s, call.node, call.triage, [from.id])
    .filter((c) => !c.blocked)
    .sort((a, b) => a.arrivalMin - b.arrivalMin)[0];
  s = setCall(s, callId, {
    failovers: [...call.failovers, { at: s.now, from: from.callSign, to: next?.vehicle.callSign ?? null, reason }],
  });
  if (!next) return handOff(s, callId, 'busy', `${from.callSign}: ${reason.toLowerCase()}. No other PES unit is free.`);
  s = setVehicle(s, next.vehicle.id, (v) => ({
    status: 'ASSIGNED', callId, node: currentNode(v), trip: { route: next.routes[next.plan], doneMin: 0 },
  }));
  s = setCall(s, callId, {
    status: 'ASSIGNED',
    vehicleId: next.vehicle.id,
    plan: next.plan,
    routes: next.routes,
    promisedAt: s.now + next.arrivalMin * MINUTE,
  });
  const late = next.arrivalMin > TARGET_MIN[call.triage] ? `, past the ${TARGET_MIN[call.triage]} min target` : '';
  return report(
    s, 'Dispatcher',
    `${callId}: ${from.callSign} replaced by ${next.vehicle.callSign} (${reason.toLowerCase()}), about ${Math.ceil(next.arrivalMin)} min away${late}.`,
    'alert',
  );
}

function breakdown(s: State, actor: string, vehicleId: string, reason: string): State {
  const v = vehicleOf(s, vehicleId);
  if (!v || v.status === 'BREAKDOWN') return s;
  const node = currentNode(v);
  const call = v.callId ? callOf(s, v.callId) : undefined;
  s = setVehicle(s, vehicleId, { status: 'BREAKDOWN', node, trip: null, callId: null, downSince: s.now });
  s = report(s, actor, `${v.callSign} out of service: ${reason.toLowerCase()}.`, 'alert');
  if (!call || !isOpen(call)) return s;
  if (v.type === 'BIKE') return setCall(s, call.id, { bikeId: null });
  if (call.status === 'AT_HOSPITAL') return s; // the patient has already arrived
  // With a patient on board, the backup has to meet the stranded vehicle.
  if (call.status === 'TO_HOSPITAL') s = setCall(s, call.id, { node, place: `${v.callSign}, stopped en route` });
  return reassign(s, call.id, v, reason);
}

function setMode(s: State, actor: string, mode: TrafficMode): State {
  if (mode === s.mode) return s;
  s = log({ ...s, mode }, actor, `Traffic set to ${MODE_LABEL[mode]}. Active routes recalculated.`);
  for (const { id } of s.calls.filter(isOpen)) {
    const call = callOf(s, id)!;
    const v = vehicleOf(s, call.vehicleId);
    if (!v?.trip) continue;
    s = reroute(s, call, call.plan);
    const routes = callOf(s, id)!.routes!;
    const better = preferredPlan(routes);
    if (better !== call.plan) s = reroute(s, callOf(s, id)!, better);
    if (call.status === 'TO_HOSPITAL' || !call.promisedAt) continue;

    const remaining = vehicleOf(s, v.id)!.trip!.route.min;
    if (s.now + remaining * MINUTE <= call.promisedAt + DELAY_LIMIT_MIN * MINUTE) continue;
    const quicker = rankVehicles(s, call.node, call.triage, [v.id]).some((c) => !c.blocked && c.arrivalMin < remaining - 1);
    if (!quicker) {
      s = log(s, 'Dispatcher', `${id}: ${v.callSign} is running late; no other unit is quicker.`, 'warn');
      continue;
    }
    s = release(s, v.id);
    // The released unit is excluded from reassignment.
    s = reassign(s, id, v, 'Delay above limit');
  }
  return s;
}

// --- reducer ---

export function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'tick':
      return tick(s, a.ms);
    case 'createCall':
      return createCall(s, a.input);
    case 'setMode':
      return setMode(s, a.actor, a.mode);
    case 'setSettings':
      return { ...s, settings: a.settings };
    case 'crash':
      return crash(s, a.actor, a.place);
    case 'setHomes': {
      const moving = s.vehicles.filter((v) => a.homes[v.id] && a.homes[v.id] !== v.home);
      for (const v of moving) {
        s = setVehicle(s, v.id, { home: a.homes[v.id] });
        // Busy vehicles go to the new place after their call.
        if (v.status === 'AVAILABLE') s = release(s, v.id);
      }
      if (!moving.length) return s;
      const list = moving.map((v) => `${v.callSign} to ${placeById(a.homes[v.id]).name}`).join(', ');
      return notify(log(s, a.actor, `Waiting places changed: ${list}.`), `${moving.length} ambulances have a new waiting place.`);
    }
    case 'dismissNotice':
      return { ...s, notice: null };
    case 'reset':
      return a.state;
    case 'breakdown':
      return breakdown(s, a.actor, a.vehicleId, a.reason);

    case 'choosePlan': {
      const call = callOf(s, a.callId);
      if (!call || call.plan === a.plan) return s;
      return log(reroute(s, call, a.plan), a.actor, `${call.id}: switched to route ${a.plan}.`);
    }
    case 'leaveScene': {
      const call = callOf(s, a.callId);
      const v = vehicleOf(s, call?.vehicleId ?? null);
      if (!call || !v || call.status !== 'ON_SCENE') return s;
      const routes = planRoutes(v.node, HOSPITAL_NODE, s.mode, s.settings, v.type);
      const plan = preferredPlan(routes);
      s = setVehicle(s, v.id, { status: 'TO_HOSPITAL', trip: { route: routes[plan], doneMin: 0 } });
      s = setCall(s, call.id, { status: 'TO_HOSPITAL', routes, plan, bikeId: null });
      s = release(s, call.bikeId);
      return report(s, a.actor, `${call.id}: ${v.callSign} left the scene for the hospital.`);
    }
    case 'confirmHandover': {
      const call = callOf(s, a.callId);
      if (!call || call.status !== 'AT_HOSPITAL') return s;
      s = setCall(s, call.id, { status: 'CLOSED', times: { ...call.times, t5: s.now } });
      s = report(s, a.actor, `${call.id}: patient handed over (T5).`);
      // A vehicle that broke down at the door stays out of service.
      return vehicleOf(s, call.vehicleId)?.callId === call.id ? release(s, call.vehicleId) : s;
    }
    case 'setTriage': {
      const call = callOf(s, a.callId);
      if (!call || call.triage === a.triage) return s;
      return report(setCall(s, call.id, { triage: a.triage }), a.actor, `${call.id}: priority changed to ${TRIAGE_LABEL[a.triage].toLowerCase()}.`, 'warn');
    }
    case 'setReadiness':
      return setCall(s, a.callId, (c) => ({ readiness: { ...c.readiness, ...a.patch } }));

    case 'repair': {
      const v = vehicleOf(s, a.vehicleId);
      if (!v || v.status !== 'BREAKDOWN') return s;
      s = setVehicle(s, v.id, { downSince: null, downMs: v.downMs + s.now - (v.downSince ?? s.now) });
      return report(release(s, v.id), a.actor, `${v.callSign} repaired and available.`);
    }
    case 'toggleMaintenance': {
      const v = vehicleOf(s, a.vehicleId);
      if (v?.status === 'AVAILABLE') {
        s = setVehicle(s, v.id, { status: 'MAINTENANCE', node: currentNode(v), trip: null, downSince: s.now });
        return log(s, a.actor, `${v.callSign} taken in for maintenance.`, 'warn');
      }
      if (v?.status === 'MAINTENANCE') {
        s = setVehicle(s, v.id, { downSince: null, downMs: v.downMs + s.now - (v.downSince ?? s.now), serviceDueKm: 5000 });
        return log(release(s, v.id), a.actor, `${v.callSign} serviced and available.`);
      }
      return s;
    }
    case 'toggleGps': {
      const v = vehicleOf(s, a.vehicleId);
      if (!v) return s;
      s = setVehicle(s, v.id, { gpsOn: !v.gpsOn });
      if (!v.gpsOn) return log(s, 'GPS', `${v.callSign} signal restored.`);
      if (v.ownership === 'PARTNER') {
        s = { ...s, penalties: [...s.penalties, { at: s.now, vehicleId: v.id, reason: 'GPS signal lost', rupees: GPS_LOSS_RUPEES }] };
      }
      return report(s, 'GPS', `${v.callSign} signal lost. It will not be sent on new calls.`, 'alert');
    }
    case 'toggleDuty': {
      const p = s.paramedics.find((x) => x.id === a.paramedicId);
      if (!p) return s;
      const v = s.vehicles.find((x) => x.paramedicId === p.id);
      if (p.onDuty && v?.callId) return notify(s, `${p.name} is on a call with ${v.callSign} and cannot go off duty.`, 'warn');
      s = { ...s, paramedics: patch(s.paramedics, p.id, { onDuty: !p.onDuty }) };
      const effect = v ? ` ${v.callSign} ${p.onDuty ? 'cannot be dispatched' : 'can be dispatched'}.` : '';
      return report(s, a.actor, `${p.name} is ${p.onDuty ? 'off' : 'on'} duty.${effect}`, p.onDuty ? 'warn' : 'info');
    }

    case 'addVehicle': {
      const i = a.input;
      const primaries = s.vehicles.filter((v) => v.type !== 'BIKE' && !v.reserve).length;
      const reserve = i.type !== 'BIKE' && primaries >= s.settings.maxPrimary;
      const vehicle: Vehicle = {
        ...i,
        id: `V-${s.seq + 1}`,
        reserve,
        status: 'AVAILABLE',
        node: nearestNode(placeById(i.home)),
        trip: null,
        turnoutSec: 60,
        gpsOn: true,
        equipmentOk: true,
        serviceDueKm: 5000,
        downSince: null,
        downMs: 0,
        callId: null,
      };
      s = { ...s, vehicles: [...s.vehicles, vehicle] };
      return report(s, a.actor, `${i.callSign} registered${reserve ? ` as a reserve: there are already ${primaries} primary units` : ''}.`);
    }
    case 'addDriver':
      s = { ...s, drivers: [...s.drivers, { ...a.input, id: `D-${s.seq + 1}`, payDue: false }] };
      return report(s, a.actor, `Driver ${a.input.name} registered.`);
    case 'addParamedic':
      s = { ...s, paramedics: [...s.paramedics, { ...a.input, id: `P-${s.seq + 1}`, payDue: false, onDuty: true }] };
      return report(s, a.actor, `Paramedic ${a.input.name} registered and on duty.`);
  }
}
