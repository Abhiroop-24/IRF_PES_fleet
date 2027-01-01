// Builds src/data/network.json, the road graph the app routes on, from OpenStreetMap.
//
//   node scripts/build-network.mjs              download from the Overpass API
//   node scripts/build-network.mjs roads.json   reuse a saved Overpass response
//
// Data © OpenStreetMap contributors, ODbL. The app reads the generated file, so it runs offline.
import { readFileSync, writeFileSync } from 'node:fs';

// PES University Hospital, Electronic City.
const HUB = { lat: 12.8628, lng: 77.6663 };
const KEEP_KM = 6.5; // service zone is 5 km; the margin lets routes leave and re-enter it
const KEEP_RESIDENTIAL_KM = 5.1;
const CAMPUS_M = 800;
const BBOX = '12.800,77.602,12.922,77.730';
// Order matters: the app stores a road's class as an index into this list.
const CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential'];
const SCALE = 1e5;
const KM_LAT = 110.57;
const KM_LNG = 111.32 * Math.cos((HUB.lat * Math.PI) / 180);

const km = (a, b) => Math.hypot((a[0] - b[0]) * KM_LAT, (a[1] - b[1]) * KM_LNG);

async function load() {
  if (process.argv[2]) return JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const kinds = CLASSES.flatMap((c) => [c, `${c}_link`]).join('|');
  // Service roads are only needed on the campus, to join the hospital to its gate.
  const campus = `way["highway"="service"]["service"!="parking_aisle"](around:${CAMPUS_M},${HUB.lat},${HUB.lng})`;
  const query = `[out:json][timeout:90];(way["highway"~"^(${kinds})$"](${BBOX});${campus};);out tags geom qt;`;
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'User-Agent': 'map-build-script/1.0' },
    body: new URLSearchParams({ data: query }),
  });
  if (!res.ok) throw new Error(`Overpass returned ${res.status}`);
  return res.json();
}

/** Douglas-Peucker, tolerance in km. */
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  const bx = (b[1] - a[1]) * KM_LNG;
  const by = (b[0] - a[0]) * KM_LAT;
  const len = Math.hypot(bx, by);
  let worst = 0;
  let at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const px = (pts[i][1] - a[1]) * KM_LNG;
    const py = (pts[i][0] - a[0]) * KM_LAT;
    const d = len ? Math.abs(px * by - py * bx) / len : Math.hypot(px, py);
    if (d > worst) [worst, at] = [d, i];
  }
  if (worst <= tol) return [a, b];
  return [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)];
}

const ways = (await load()).elements.filter((w) => w.geometry?.length > 1);
const key = (p) => `${p[0]},${p[1]}`;
const uses = new Map();
for (const w of ways) {
  w.pts = w.geometry.map((g) => [g.lat, g.lon]);
  w.pts.forEach((p, i) => {
    const end = i === 0 || i === w.pts.length - 1;
    uses.set(key(p), (uses.get(key(p)) ?? 0) + (end ? 2 : 1));
  });
}

// Split ways at junctions.
let edges = [];
for (const w of ways) {
  const service = w.tags.highway === 'service';
  const cls = service ? CLASSES.length - 1 : CLASSES.indexOf(w.tags.highway.replace('_link', ''));
  const oneway = w.tags.oneway === 'yes' || w.tags.oneway === '-1' || w.tags.junction === 'roundabout' || cls === 0;
  const pts = w.tags.oneway === '-1' ? [...w.pts].reverse() : w.pts;
  let start = 0;
  for (let i = 1; i < pts.length; i++) {
    if (uses.get(key(pts[i])) < 2) continue;
    const seg = pts.slice(start, i + 1);
    start = i;
    const limit = cls === CLASSES.length - 1 ? KEEP_RESIDENTIAL_KM : KEEP_KM;
    if (seg.some((p) => km(p, [HUB.lat, HUB.lng]) > limit)) continue;
    const length = seg.slice(1).reduce((s, p, j) => s + km(seg[j], p), 0);
    edges.push({ a: key(seg[0]), b: key(seg.at(-1)), service, cls, oneway, name: w.tags['name:en'] ?? w.tags.name ?? '', seg, length });
  }
}

// Keep only junctions that can reach, and be reached from, the hospital.
function reach(from, forward) {
  const adj = new Map();
  const add = (x, y) => (adj.get(x) ?? adj.set(x, []).get(x)).push(y);
  for (const e of edges) {
    if (forward || !e.oneway) add(e.a, e.b);
    if (!forward || !e.oneway) add(e.b, e.a);
  }
  const seen = new Set([from]);
  const stack = [from];
  while (stack.length) {
    for (const n of adj.get(stack.pop()) ?? []) {
      if (seen.has(n)) continue;
      seen.add(n);
      stack.push(n);
    }
  }
  return seen;
}
const all = [...new Set(edges.flatMap((e) => [e.a, e.b]))];
const near = all
  .map((k) => [k, km(k.split(',').map(Number), [HUB.lat, HUB.lng])])
  .sort((x, y) => x[1] - y[1])
  .slice(0, 40);
let keep = new Set();
for (const [k] of near) {
  const out = reach(k, true);
  const back = reach(k, false);
  const both = new Set([...out].filter((n) => back.has(n)));
  if (both.size > keep.size) keep = both;
}
edges = edges.filter((e) => e.a !== e.b && keep.has(e.a) && keep.has(e.b));

// Drop dead-end residential lanes. A pickup there snaps to the nearest through road.
for (let pass = 0; pass < 4; pass++) {
  const degree = new Map();
  for (const e of edges) for (const k of [e.a, e.b]) degree.set(k, (degree.get(k) ?? 0) + 1);
  edges = edges.filter((e) => e.service || e.cls !== CLASSES.length - 1 || (degree.get(e.a) > 1 && degree.get(e.b) > 1));
}

const ids = new Map();
const nodes = [];
const names = [''];
const nameIds = new Map([['', 0]]);
const enc = (p) => [Math.round((p[0] - HUB.lat) * SCALE), Math.round((p[1] - HUB.lng) * SCALE)];
const nodeId = (k) => {
  if (!ids.has(k)) {
    ids.set(k, nodes.length / 2);
    nodes.push(...enc(k.split(',').map(Number)));
  }
  return ids.get(k);
};
const out = edges.map((e) => {
  if (!nameIds.has(e.name)) nameIds.set(e.name, names.push(e.name) - 1);
  const mid = simplify(e.seg, 0.006).slice(1, -1).flatMap(enc);
  return [nodeId(e.a), nodeId(e.b), e.cls, e.oneway ? 1 : 0, Math.round(e.length * 1000), nameIds.get(e.name), ...mid];
});

const file = new URL('../src/data/network.json', import.meta.url);
const json = JSON.stringify({ hub: HUB, scale: SCALE, classes: CLASSES, names, nodes, edges: out });
writeFileSync(file, json);
const per = CLASSES.map((c, i) => `${c} ${out.filter((e) => e[2] === i).length}`).join(', ');
console.log(`${nodes.length / 2} junctions, ${out.length} segments (${per}), ${(json.length / 1024).toFixed(0)} kB`);
