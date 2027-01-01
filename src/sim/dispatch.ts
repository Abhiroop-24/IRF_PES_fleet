import { HOSPITAL } from '../data/places';
import { distanceKm, nodePoint, passedIndex, planRoutes } from '../map/network';
import type { Plan, Route, Screening, State, Triage, Vehicle } from '../types';

/** Minutes from assignment to arrival that each priority is promised. */
export const TARGET_MIN: Record<Triage, number> = { RED: 8, ORANGE: 12, GREEN: 20 };
/** How strongly arrival time outweighs the other terms for each priority. */
export const TRIAGE_FACTOR: Record<Triage, number> = { RED: 1.6, ORANGE: 1.2, GREEN: 1 };
export const RESERVE_COST = 1.5;
/** A vehicle this close to its service is taken out of the pool after the trip. */
export const SERVICE_MARGIN_KM = 250;

export interface Candidate {
  vehicle: Vehicle;
  /** Why the vehicle cannot be sent, or null if it can. */
  blocked: string | null;
  plan: Plan;
  routes: Record<Plan, Route>;
  arrivalMin: number;
  score: number;
  parts: { eta: number; distance: number; delay: number; reserve: number; als: number };
}

export function currentNode(v: Vehicle): number {
  return v.trip ? v.trip.route.nodes[passedIndex(v.trip.route, v.trip.doneMin)] : v.node;
}

export const zoneKm = (node: number) => distanceKm(nodePoint(node), HOSPITAL);

export function exclusionReason(s: Screening): string | null {
  if (s.infant) return 'Patient is under 12 months. PES units do not carry neonatal equipment.';
  if (s.childbirth) return 'Active childbirth needs a maternity unit (102/108).';
  if (s.ventilator) return 'Patient needs a ventilator. PES units do not carry one.';
  return null;
}

export function blockedReason(state: State, v: Vehicle): string | null {
  if (v.status === 'BREAKDOWN') return 'Broken down';
  if (v.status === 'MAINTENANCE') return 'In maintenance';
  if (v.status !== 'AVAILABLE') return 'On a call';
  if (!v.gpsOn) return 'GPS signal lost';
  if (!v.equipmentOk) return 'Equipment check incomplete';
  if (!v.driverId) return 'No driver assigned';
  const medic = state.paramedics.find((p) => p.id === v.paramedicId);
  if (!medic) return 'No paramedic assigned';
  if (!medic.onDuty) return 'Paramedic off duty';
  return null;
}

/** Take the alternative only when it costs at most a minute and is an easier road. */
export function preferredPlan({ A, B }: Record<Plan, Route>): Plan {
  const easier = B.hotspots.length < A.hotspots.length || B.narrowKm < A.narrowKm - 0.2;
  return easier && B.min <= A.min + 1 ? 'B' : 'A';
}

/** Scores every vehicle for a pickup. Sendable vehicles come first, lowest score first. */
export function rankVehicles(state: State, node: number, triage: Triage, exclude: string[] = []): Candidate[] {
  const w = state.settings;
  return state.vehicles
    .filter((v) => v.type !== 'BIKE' && !exclude.includes(v.id))
    .map((vehicle): Candidate => {
      const routes = planRoutes(currentNode(vehicle), node, state.mode, w, vehicle.type);
      const plan = preferredPlan(routes);
      const route = routes[plan];
      const arrivalMin = vehicle.turnoutSec / 60 + route.min;
      const parts = {
        eta: arrivalMin * w.etaWeight * TRIAGE_FACTOR[triage],
        distance: route.km * w.distanceWeight,
        delay: route.delayMin * w.delayWeight,
        reserve: vehicle.reserve ? RESERVE_COST : 0,
        als: triage === 'RED' && vehicle.type === 'ALS' ? w.alsBonus : 0,
      };
      const score = parts.eta + parts.distance + parts.delay + parts.reserve - parts.als;
      return { vehicle, blocked: blockedReason(state, vehicle), plan, routes, arrivalMin, score, parts };
    })
    .sort((a, b) => Number(!!a.blocked) - Number(!!b.blocked) || a.score - b.score);
}

/** Assumed minutes with the patient before leaving, and at the hospital door. */
export const SCENE_MIN = 12;
export const HANDOVER_MIN = 10;
