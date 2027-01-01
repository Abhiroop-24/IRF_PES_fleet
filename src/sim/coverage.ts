import { PLACES, placeById } from '../data/places';
import { minutesFrom, nearestNode, nodeCount } from '../map/network';
import type { Settings, TrafficMode, Vehicle } from '../types';
import { zoneKm } from './dispatch';

/** Where a vehicle waits and how long its crew takes to leave. */
export interface Post {
  home: string;
  turnoutSec: number;
}

const nodeOf = new Map<string, number>();
export function homeNode(place: string): number {
  let node = nodeOf.get(place);
  if (node === undefined) nodeOf.set(place, (node = nearestNode(placeById(place))));
  return node;
}

export const zoneNodes = (radiusKm: number) => Array.from({ length: nodeCount }, (_, n) => n).filter((n) => zoneKm(n) <= radiusKm);

/** Minutes until the first vehicle reaches each junction, with every vehicle at its post. */
export function soonestArrival(posts: Post[], mode: TrafficMode, settings: Settings): Float64Array {
  const best = new Float64Array(nodeCount).fill(Infinity);
  for (const { home, turnoutSec } of posts) {
    const from = minutesFrom(homeNode(home), mode, settings);
    for (let n = 0; n < nodeCount; n++) best[n] = Math.min(best[n], from[n] + turnoutSec / 60);
  }
  return best;
}

export const share = (minutes: Float64Array, nodes: number[], limit: number) =>
  nodes.length ? nodes.filter((n) => minutes[n] <= limit).length / nodes.length : 0;

export interface ParkingPlan {
  /** Suggested waiting place for each vehicle id. */
  homes: Record<string, string>;
}

/**
 * Looks for the waiting places, among the named landmarks in the zone, that put the most
 * junctions within `limit` minutes. Starts from several layouts and keeps making the best single
 * move or swap until none helps. Equal layouts are separated by mean arrival time.
 */
export function suggestParking(vehicles: Vehicle[], mode: TrafficMode, settings: Settings, limit: number): ParkingPlan {
  const units = vehicles.filter((v) => v.type !== 'BIKE');
  const sites = PLACES.filter((p) => zoneKm(homeNode(p.id)) <= settings.radiusKm).map((p) => p.id);
  const zone = zoneNodes(settings.radiusKm);
  const travel = sites.map((site) => {
    const all = minutesFrom(homeNode(site), mode, settings);
    return Float64Array.from(zone, (n) => all[n]);
  });
  const turnout = units.map((v) => v.turnoutSec / 60);

  const score = (layout: number[]) => {
    let reached = 0;
    let total = 0;
    for (let i = 0; i < zone.length; i++) {
      let best = Infinity;
      for (let u = 0; u < layout.length; u++) best = Math.min(best, travel[layout[u]][i] + turnout[u]);
      if (best <= limit) reached++;
      total += best;
    }
    return reached - total / zone.length / 1000;
  };
  const climb = (start: number[]) => {
    let layout = start;
    let value = score(layout);
    for (;;) {
      const options: number[][] = [];
      layout.forEach((site, u) => {
        sites.forEach((_, s) => { if (s !== site) options.push(layout.with(u, s)); });
        for (let w = u + 1; w < layout.length; w++) options.push(layout.with(u, layout[w]).with(w, site));
      });
      let next: number[] | null = null;
      for (const o of options) {
        const v = score(o);
        if (v > value + 1e-9) [next, value] = [o, v];
      }
      if (!next) return { layout, value };
      layout = next;
    }
  };

  const hospital = Math.max(0, sites.indexOf('HOSPITAL'));
  const starts = [
    units.map((v) => Math.max(0, sites.indexOf(v.home))),
    units.map(() => hospital),
    units.map((_, u) => Math.floor((u * sites.length) / units.length)),
    units.map((_, u) => sites.length - 1 - Math.floor((u * sites.length) / units.length)),
  ];
  const best = starts.map(climb).reduce((a, b) => (b.value > a.value + 1e-9 ? b : a));
  return { homes: Object.fromEntries(units.map((v, u) => [v.id, sites[best.layout[u]]])) };
}
