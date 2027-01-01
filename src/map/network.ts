import raw from '../data/network.json';
import { HOTSPOTS } from '../data/places';
import type { LatLng, Plan, Route, Settings, TrafficMode, VehicleType } from '../types';

/** One row per road class, in the order the build script writes them. */
interface RoadClass {
  name: string;
  /** Free-flow ambulance speed, km/h. */
  kmh: number;
  /** Travel time multiplier in each traffic mode. */
  rush: number;
  lateNight: number;
}

// Assumed values. They need calibrating against GPS traces or a traffic API.
export const ROAD_CLASSES: RoadClass[] = [
  { name: 'Expressway, elevated road', kmh: 60, rush: 1.1, lateNight: 1 },
  { name: 'Highway (Hosur Road)', kmh: 42, rush: 1.9, lateNight: 1.1 },
  { name: 'Primary', kmh: 36, rush: 1.8, lateNight: 1.1 },
  { name: 'Secondary', kmh: 32, rush: 1.7, lateNight: 1.1 },
  { name: 'Tertiary', kmh: 27, rush: 1.5, lateNight: 1.05 },
  { name: 'Minor', kmh: 20, rush: 1.3, lateNight: 1 },
  { name: 'Residential lane', kmh: 16, rush: 1.2, lateNight: 1 },
];
const NARROW = 5; // classes from here on count as narrow
const HOTSPOT_KM = 0.25;
const HOTSPOT_SLOWDOWN = 1.5;
/** Share of traffic delay a motorbike still suffers. */
const BIKE_DELAY_SHARE = 0.35;

const { hub, scale, names } = raw;
const coords = raw.nodes as number[];
const edges = raw.edges as number[][]; // [from, to, class, oneway, metres, name, ...midpoints]
export const nodeCount = coords.length / 2;

const KM_LAT = 110.57;
const KM_LNG = 111.32 * Math.cos((hub.lat * Math.PI) / 180);

export function distanceKm(a: LatLng, b: LatLng): number {
  return Math.hypot((a.lat - b.lat) * KM_LAT, (a.lng - b.lng) * KM_LNG);
}

const decode = (y: number, x: number): LatLng => ({ lat: hub.lat + y / scale, lng: hub.lng + x / scale });
export const nodePoint = (n: number): LatLng => decode(coords[n * 2], coords[n * 2 + 1]);

export function nearestNode(p: LatLng): number {
  let best = 0;
  let bestKm = Infinity;
  for (let n = 0; n < nodeCount; n++) {
    const d = distanceKm(nodePoint(n), p);
    if (d < bestKm) [best, bestKm] = [n, d];
  }
  return best;
}

function edgePoints(id: number, from: number): LatLng[] {
  const e = edges[id];
  const pts = [nodePoint(e[0])];
  for (let i = 6; i < e.length; i += 2) pts.push(decode(e[i], e[i + 1]));
  pts.push(nodePoint(e[1]));
  return e[0] === from ? pts : pts.reverse();
}

/** Road geometry grouped by class, for drawing the base map. */
export const roadLines: LatLng[][][] = ROAD_CLASSES.map((_, cls) =>
  edges.flatMap((e, id) => (e[2] === cls ? [edgePoints(id, e[0])] : [])),
);

// Adjacency as linked lists in typed arrays: each road has one slot per direction of travel.
const head = new Int32Array(nodeCount).fill(-1);
const next = new Int32Array(edges.length * 2).fill(-1);
const target = new Int32Array(edges.length * 2);
function link(slot: number, a: number, b: number) {
  target[slot] = b;
  next[slot] = head[a];
  head[a] = slot;
}
edges.forEach((e, id) => {
  link(id * 2, e[0], e[1]);
  if (!e[3]) link(id * 2 + 1, e[1], e[0]);
});

const edgeHotspots: number[][] = edges.map((_, id) => {
  const pts = edgePoints(id, edges[id][0]);
  return HOTSPOTS.flatMap((h, i) => (pts.some((p) => distanceKm(p, h) < HOTSPOT_KM) ? [i] : []));
});

interface Costs {
  free: Float64Array;
  time: Float64Array;
  active: boolean[];
}
const costCache = new Map<string, Costs>();

function costs(mode: TrafficMode, severity: number, type: VehicleType): Costs {
  const bike = type === 'BIKE';
  const key = `${mode}/${severity}/${bike}`;
  const hit = costCache.get(key);
  if (hit) return hit;
  const free = new Float64Array(edges.length);
  const time = new Float64Array(edges.length);
  const active = HOTSPOTS.map((h) => h.activeIn.includes(mode));
  edges.forEach((e, id) => {
    const cls = ROAD_CLASSES[e[2]];
    let slow = mode === 'NORMAL' ? 1 : mode === 'RUSH' ? cls.rush : cls.lateNight;
    if (edgeHotspots[id].some((h) => active[h])) slow *= HOTSPOT_SLOWDOWN;
    const extra = (slow - 1) * severity * (bike ? BIKE_DELAY_SHARE : 1);
    free[id] = (e[4] / 1000 / cls.kmh) * 60;
    time[id] = free[id] * (1 + extra);
  });
  if (costCache.size > 24) costCache.clear();
  const made = { free, time, active };
  costCache.set(key, made);
  return made;
}

/** Dijkstra with a binary heap. Returns the slot used to reach each junction. */
function search(start: number, stop: number | null, cost: (edge: number) => number) {
  const dist = new Float64Array(nodeCount).fill(Infinity);
  const via = new Int32Array(nodeCount).fill(-1);
  const heapNode: number[] = [start];
  const heapCost: number[] = [0];
  dist[start] = 0;

  const push = (n: number, c: number) => {
    let i = heapNode.length;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (heapCost[up] <= c) break;
      heapNode[i] = heapNode[up];
      heapCost[i] = heapCost[up];
      i = up;
    }
    heapNode[i] = n;
    heapCost[i] = c;
  };
  const pop = (): [number, number] => {
    const top: [number, number] = [heapNode[0], heapCost[0]];
    const n = heapNode.pop()!;
    const c = heapCost.pop()!;
    const size = heapNode.length;
    if (size) {
      let i = 0;
      for (;;) {
        let kid = i * 2 + 1;
        if (kid >= size) break;
        if (kid + 1 < size && heapCost[kid + 1] < heapCost[kid]) kid++;
        if (heapCost[kid] >= c) break;
        heapNode[i] = heapNode[kid];
        heapCost[i] = heapCost[kid];
        i = kid;
      }
      heapNode[i] = n;
      heapCost[i] = c;
    }
    return top;
  };

  while (heapNode.length) {
    const [n, c] = pop();
    if (c > dist[n]) continue;
    if (n === stop) break;
    for (let slot = head[n]; slot !== -1; slot = next[slot]) {
      const m = target[slot];
      const d = c + cost(slot >> 1);
      if (d < dist[m]) {
        dist[m] = d;
        via[m] = slot;
        push(m, d);
      }
    }
  }
  return { dist, via };
}

function describe(from: number, edgeIds: number[], c: Costs): Route {
  const nodes = [from];
  const at = [0];
  const spots = new Set<number>();
  const roadKm = new Map<string, number>();
  let km = 0;
  let free = 0;
  let narrowKm = 0;
  for (const id of edgeIds) {
    const e = edges[id];
    const here = nodes[nodes.length - 1];
    const len = e[4] / 1000;
    nodes.push(e[0] === here ? e[1] : e[0]);
    at.push(at[at.length - 1] + c.time[id]);
    km += len;
    free += c.free[id];
    if (e[2] >= NARROW) narrowKm += len;
    for (const h of edgeHotspots[id]) if (c.active[h]) spots.add(h);
    const name = names[e[5]];
    if (name) roadKm.set(name, (roadKm.get(name) ?? 0) + len);
  }
  const min = at[at.length - 1];
  const main = new Set([...roadKm].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n));
  return {
    nodes,
    edges: edgeIds,
    at,
    km,
    min,
    delayMin: min - free,
    narrowKm,
    hotspots: [...spots].map((h) => HOTSPOTS[h].name),
    via: [...roadKm.keys()].filter((n) => main.has(n)),
  };
}

function shortest(from: number, to: number, c: Costs, cost: (edge: number) => number): Route {
  const { via } = search(from, to, cost);
  const ids: number[] = [];
  for (let n = to; n !== from; ) {
    const slot = via[n];
    if (slot === -1) throw new Error(`No road from junction ${from} to ${to}`);
    const id = slot >> 1;
    ids.push(id);
    n = edges[id][0] === n ? edges[id][1] : edges[id][0];
  }
  return describe(from, ids.reverse(), c);
}

/**
 * Plan A is the fastest route in current traffic. Plan B is searched again with the roads
 * in A, narrow lanes and active hotspots made more expensive, so it takes a different corridor
 * where there is one. Both report true, unpenalised times.
 */
export function planRoutes(
  from: number,
  to: number,
  mode: TrafficMode,
  settings: Settings,
  type: VehicleType = 'ALS',
): Record<Plan, Route> {
  const c = costs(mode, settings.peakSeverity, type);
  const A = shortest(from, to, c, (e) => c.time[e]);
  const used = new Set(A.edges);
  const B = shortest(from, to, c, (e) => {
    let t = c.time[e];
    if (used.has(e)) t *= 2;
    if (edges[e][2] >= NARROW) t *= 1.5;
    if (edgeHotspots[e].some((h) => c.active[h])) t *= 1.5;
    return t;
  });
  return { A, B };
}

/** Travel minutes from `from` to every junction, in one search. */
export function minutesFrom(from: number, mode: TrafficMode, settings: Settings): Float64Array {
  const c = costs(mode, settings.peakSeverity, 'ALS');
  return search(from, null, (e) => c.time[e]).dist;
}

/** Share of B's length that also lies on A. */
export function overlap({ A, B }: Record<Plan, Route>): number {
  if (!B.edges.length) return 1;
  const used = new Set(A.edges);
  const metres = (ids: number[]) => ids.reduce((s, e) => s + edges[e][4], 0);
  return metres(B.edges.filter((e) => used.has(e))) / metres(B.edges);
}

const lineCache = new WeakMap<Route, LatLng[]>();
export function routeLine(route: Route): LatLng[] {
  let line = lineCache.get(route);
  if (!line) {
    line = route.edges.flatMap((id, i) => edgePoints(id, route.nodes[i]));
    lineCache.set(route, line);
  }
  return line;
}

/** Index of the last junction passed after `min` minutes on the route. */
export function passedIndex(route: Route, min: number): number {
  let i = 0;
  while (i < route.at.length - 1 && route.at[i + 1] <= min) i++;
  return i;
}

export function pointOnRoute(route: Route, min: number): LatLng {
  const i = passedIndex(route, min);
  if (i >= route.edges.length) return nodePoint(route.nodes[i]);
  const pts = edgePoints(route.edges[i], route.nodes[i]);
  let left = (min - route.at[i]) / (route.at[i + 1] - route.at[i] || 1);
  const lengths = pts.slice(1).map((p, j) => distanceKm(pts[j], p));
  left *= lengths.reduce((s, l) => s + l, 0);
  for (let j = 0; j < lengths.length; j++) {
    if (left <= lengths[j] || j === lengths.length - 1) {
      const t = lengths[j] ? Math.min(1, left / lengths[j]) : 0;
      return { lat: pts[j].lat + (pts[j + 1].lat - pts[j].lat) * t, lng: pts[j].lng + (pts[j + 1].lng - pts[j].lng) * t };
    }
    left -= lengths[j];
  }
  return pts[pts.length - 1];
}

/** Compass bearing from `a` to `b` in degrees. */
export const bearing = (a: LatLng, b: LatLng) => (Math.atan2((b.lng - a.lng) * KM_LNG, (b.lat - a.lat) * KM_LAT) * 180) / Math.PI;

/** The route cut into stretches by how much traffic slows them: 0 little, 1 slow, 2 very slow. */
export function trafficLines(route: Route): { level: number; points: LatLng[] }[] {
  const out: { level: number; points: LatLng[] }[] = [];
  route.edges.forEach((id, i) => {
    const e = edges[id];
    const ratio = (route.at[i + 1] - route.at[i]) / ((e[4] / 1000 / ROAD_CLASSES[e[2]].kmh) * 60 || 1);
    const level = ratio >= 2 ? 2 : ratio >= 1.6 ? 1 : 0;
    const points = edgePoints(id, route.nodes[i]);
    const last = out.at(-1);
    if (last?.level === level) last.points.push(...points.slice(1));
    else out.push({ level, points });
  });
  return out;
}

export interface Turn { metres: number; side: 'left' | 'right' | 'arrive'; road: string }

/** A point about 25 m along the line, so a kink at the junction itself does not count as a turn. */
function ahead(points: LatLng[]): LatLng {
  return points.find((p) => distanceKm(points[0], p) >= 0.025) ?? points[points.length - 1];
}

/** The next turn on the route after `min` minutes, or the arrival if none is left. */
export function nextTurn(route: Route, min: number): Turn {
  const i = passedIndex(route, min);
  if (i >= route.edges.length) return { metres: 0, side: 'arrive', road: '' };
  const part = (min - route.at[i]) / (route.at[i + 1] - route.at[i] || 1);
  let metres = edges[route.edges[i]][4] * (1 - Math.min(1, Math.max(0, part)));
  for (let k = i + 1; k < route.edges.length; k++) {
    const node = route.nodes[k];
    let roads = 0;
    for (const [a, b] of incident(node)) roads += Number(a === node) + Number(b === node);
    const back = ahead(edgePoints(route.edges[k - 1], node));
    const on = ahead(edgePoints(route.edges[k], node));
    const angle = ((bearing(nodePoint(node), on) - bearing(back, nodePoint(node)) + 540) % 360) - 180;
    if (roads > 2 && Math.abs(angle) >= 40) return { metres, side: angle < 0 ? 'left' : 'right', road: names[edges[route.edges[k]][5]] ?? '' };
    metres += edges[route.edges[k]][4];
  }
  return { metres, side: 'arrive', road: '' };
}

let touching: Map<number, number[][]> | null = null;
function incident(node: number): number[][] {
  if (!touching) {
    touching = new Map();
    for (const e of edges) for (const n of new Set([e[0], e[1]])) touching.set(n, [...(touching.get(n) ?? []), e]);
  }
  return touching.get(node) ?? [];
}
