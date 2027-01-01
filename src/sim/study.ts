import { minutesFrom, planRoutes } from '../map/network';
import type { Route, State, TrafficMode, Triage, Vehicle } from '../types';
import { homeNode, zoneNodes } from './coverage';
import { currentNode, rankVehicles, TARGET_MIN } from './dispatch';

/** Assumed time the crew spends with the patient, and at the hospital door. */
export const SCENE_MIN = 12;
export const HANDOVER_MIN = 10;
/** Assumed mix of priorities. */
export const MIX: Record<Triage, number> = { RED: 0.3, ORANGE: 0.45, GREEN: 0.25 };

export interface StudyCall {
  /** Minutes from the start of the run. */
  at: number;
  node: number;
  triage: Triage;
}
export interface Strategy {
  id: string;
  /** Waiting place for each vehicle id. */
  homes: Record<string, string>;
  /** `dispatcher` uses the app's scoring; `basic` sends the free vehicle that gets there first. */
  choose: 'dispatcher' | 'basic';
}
export interface StudyResult {
  /** Minutes from call to arrival, in call order. Includes any wait for a free vehicle. */
  response: number[];
  mean: number;
  slowTenth: number;
  onTarget: number;
  criticalOnTarget: number;
}

/** Small seeded generator (mulberry32), so a run can be repeated exactly. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Calls at random junctions in the zone, arriving at random around the given hourly rate. */
export function makeCalls(count: number, perHour: number, radiusKm: number, seed: number): StudyCall[] {
  const next = random(seed);
  const zone = zoneNodes(radiusKm);
  let at = 0;
  return Array.from({ length: count }, () => {
    at += (-Math.log(1 - next()) * 60) / perHour;
    const node = zone[Math.floor(next() * zone.length)];
    const r = next();
    return { at, node, triage: r < MIX.RED ? 'RED' : r < MIX.RED + MIX.ORANGE ? 'ORANGE' : 'GREEN' };
  });
}

/**
 * Runs the calls through the fleet with one strategy. Every call gets a PES vehicle: nothing is
 * handed to 108/112, so strategies are judged on the same calls. Yields after each call.
 */
export function* runStudy(state: State, calls: StudyCall[], strategy: Strategy, mode: TrafficMode): Generator<number, StudyResult> {
  const { settings } = state;
  const hospital = homeNode('HOSPITAL');
  const world: State = { ...state, mode, calls: [], paramedics: state.paramedics.map((p) => ({ ...p, onDuty: true })) };
  const wayHome = new Map<string, Route>();
  const units = state.vehicles.filter((v) => v.type !== 'BIKE').map((v) => {
    const home = strategy.homes[v.id] ?? v.home;
    if (!wayHome.has(home)) wayHome.set(home, planRoutes(hospital, homeNode(home), mode, settings).A);
    return { v: { ...v, home, gpsOn: true, equipmentOk: true, callId: null } as Vehicle, freeAt: -Infinity };
  });

  // Times from every starting point used so far. Posts and the roads back to them repeat a lot.
  const fromCache = new Map<number, Float64Array>();
  const timesFrom = (node: number) => {
    let times = fromCache.get(node);
    if (!times) fromCache.set(node, (times = minutesFrom(node, mode, settings)));
    return times;
  };

  const response: number[] = [];
  for (const [i, call] of calls.entries()) {
    const start = Math.max(call.at, Math.min(...units.map((u) => u.freeAt)));
    // Free vehicles are at their post, or on the way back to it from the hospital.
    world.vehicles = units.filter((u) => u.freeAt <= start).map((u) => {
      const route = wayHome.get(u.v.home)!;
      const gone = start - u.freeAt;
      return { ...u.v, status: 'AVAILABLE', node: homeNode(u.v.home), trip: gone < route.min ? { route, doneMin: gone } : null };
    });
    let sent: { vehicle: Vehicle; arrivalMin: number };
    if (strategy.choose === 'dispatcher') {
      const ready = rankVehicles(world, call.node, call.triage).filter((c) => !c.blocked);
      sent = ready.find((c) => c.arrivalMin <= TARGET_MIN[call.triage]) ?? ready.reduce((a, b) => (b.arrivalMin < a.arrivalMin ? b : a));
    } else {
      sent = world.vehicles
        .map((vehicle) => ({ vehicle, arrivalMin: vehicle.turnoutSec / 60 + timesFrom(currentNode(vehicle))[call.node] }))
        .reduce((a, b) => (b.arrivalMin < a.arrivalMin ? b : a));
    }

    const arrived = start + sent.arrivalMin;
    response.push(arrived - call.at);
    units.find((u) => u.v.id === sent.vehicle.id)!.freeAt =
      arrived + SCENE_MIN + minutesFrom(call.node, mode, settings)[hospital] + HANDOVER_MIN;
    yield i + 1;
  }

  const sorted = response.toSorted((a, b) => a - b);
  const met = calls.map((c, i) => response[i] <= TARGET_MIN[c.triage]);
  const critical = met.filter((_, i) => calls[i].triage === 'RED');
  const part = (list: boolean[]) => (list.length ? list.filter(Boolean).length / list.length : 0);
  return {
    response,
    mean: response.reduce((s, r) => s + r, 0) / response.length,
    slowTenth: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))],
    onTarget: part(met),
    criticalOnTarget: part(critical),
  };
}
