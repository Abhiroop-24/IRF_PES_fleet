import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { HOSPITAL, HOTSPOTS, PLACES } from '../data/places';
import { vehicleStatus } from '../format';
import { WORDS } from '../i18n';
import { nodePoint, passedIndex, pointOnRoute, roadLines, routeLine } from '../map/network';
import { useSimulation } from '../simulation';
import type { Call, LatLng, Route, State, Vehicle } from '../types';

const Map3D = lazy(() => import('./Map3D'));

// The base map is drawn on a canvas in kilometres from the hospital; routes, pins and
// vehicles sit above it in an SVG in screen pixels.
const KM_LAT = 110.57;
const KM_LNG = 111.32 * Math.cos((HOSPITAL.lat * Math.PI) / 180);
const toKm = (p: LatLng) => ({ x: (p.lng - HOSPITAL.lng) * KM_LNG, y: (HOSPITAL.lat - p.lat) * KM_LAT });
const toLatLng = (x: number, y: number): LatLng => ({ lat: HOSPITAL.lat - y / KM_LAT, lng: HOSPITAL.lng + x / KM_LNG });

let roadPaths: Path2D[] | null = null;
function paths(): Path2D[] {
  roadPaths ??= roadLines.map((lines) => {
    const path = new Path2D();
    for (const line of lines) {
      line.forEach((p, i) => {
        const { x, y } = toKm(p);
        if (i) path.lineTo(x, y);
        else path.moveTo(x, y);
      });
    }
    return path;
  });
  return roadPaths;
}

// Casing and fill by road class; widths in pixels at the default zoom.
const ROAD_STYLE = [
  { width: 3, fill: '#e9d9a8', casing: '#cdb977' },
  { width: 4, fill: '#f6e7b8', casing: '#d3c080' },
  { width: 3, fill: '#ffffff', casing: '#c3c9cf' },
  { width: 2.4, fill: '#ffffff', casing: '#c9ced4' },
  { width: 1.6, fill: '#ffffff', casing: '#d3d7db' },
  { width: 0.7, fill: '#dde0e2' },
  { width: 0.7, fill: '#dde0e2' },
];

const REACHED = '#2f6fc4';
const MISSED = '#f0a36b';

interface View { x: number; y: number; zoom: number } // zoom: pixels per km
const MIN_ZOOM = 30;
const MAX_ZOOM = 600;
const clamp = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

interface Props {
  call?: Call | null;
  /** Called with the clicked position when the map is used to choose a pickup. */
  onPick?: (p: LatLng) => void;
  picked?: LatLng | null;
  className?: string;
  /** Words for the four legend entries, in order. */
  legend?: [string, string, string, string];
  /** Colours each junction in the zone by whether it is reached within `limit` minutes. */
  reach?: { minutes: Float64Array; limit: number; nodes: number[] };
  /** Vehicle to ring on the map. */
  focus?: string | null;
  onVehicle?: (id: string) => void;
  /** Draws these waiting places instead of the live vehicles. */
  posts?: { id: string; label: string; node: number }[];
  /** Show only the vehicles sent to this call, as a caller or driver would want. */
  own?: boolean;
  /** Open the 3D view behind the ambulance. */
  chase?: boolean;
}

function shown(state: State, { call, own, onPick }: Props): Vehicle[] {
  // Someone choosing a pickup sees who is waiting, not vehicles busy elsewhere.
  if (onPick) return state.vehicles.filter((v) => v.status === 'AVAILABLE' && !v.trip);
  if (own && call) return state.vehicles.filter((v) => v.callId === call.id);
  return state.vehicles;
}

/** The built-in map, replaced by the 3D street map while a call is running and the internet is there. */
export function MapView(props: Props) {
  const { state } = useSimulation();
  const { call, className = '' } = props;
  const [flat, setFlat] = useState(false);
  const [readyFor, setReadyFor] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const running = !!call?.vehicleId && call.status !== 'CLOSED' && call.status !== 'HANDED_OFF' && !props.onPick && !props.posts && !props.reach;
  const want = running && !flat && !failed;
  const look = state.mode === 'LATE_NIGHT' ? 'night' : 'day';
  const ready = readyFor === look;
  const pick = (next: boolean) => { setFlat(next); setReadyFor(null); setFailed(false); };
  return (
    <div className={`relative ${className}`}>
      {!(want && ready) && <FlatMap {...props} className="h-full w-full !absolute inset-0" />}
      {want && (
        <div className="absolute inset-0" style={{ visibility: ready ? 'visible' : 'hidden' }}>
          <Suspense fallback={null}>
            <Map3D key={look} night={look === 'night'} call={call} vehicles={shown(state, props)} chase={props.chase} onVehicle={props.onVehicle}
              onReady={() => setReadyFor(look)} onFail={() => { setFailed(true); setReadyFor(null); }} />
          </Suspense>
        </div>
      )}
      {running && (
        <div className="absolute left-3 top-3 flex items-center gap-1.5" role="group" aria-label="Map type">
          <button className={`btn btn-small ${want ? 'btn-main' : ''}`} aria-pressed={want} onClick={() => pick(false)}>3D</button>
          <button className={`btn btn-small ${want ? '' : 'btn-main'}`} aria-pressed={!want} onClick={() => pick(true)}>2D</button>
          {failed && <span className="bg-white px-2 py-1 text-[14px]">3D needs the internet.</span>}
        </div>
      )}
    </div>
  );
}

function FlatMap(props: Props) {
  const { call, onPick, picked, className = '', legend = WORDS.en.legend, reach, posts, focus, onVehicle } = props;
  const { state } = useSimulation();
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [moved, setMoved] = useState<{ key: string; view: View } | null>(null);

  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  // Until the user moves the map it frames the active call, or the whole service zone.
  const radius = state.settings.radiusKm;
  const fitKey = call?.routes ? `${call.id}/${call.status === 'TO_HOSPITAL'}/${call.vehicleId}` : `zone/${radius}`;
  const fitted = useMemo((): View => {
    const { w, h } = size;
    const pts = call?.routes ? [...routeLine(call.routes.A), ...routeLine(call.routes.B), HOSPITAL].map(toKm) : null;
    if (!pts) return { x: 0, y: 0, zoom: clamp(Math.min(w, h) / (radius * 2.12)) };
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const zoom = Math.min((w - 160) / Math.max(0.5, x1 - x0), (h - 110) / Math.max(0.5, y1 - y0), 260);
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, zoom: clamp(zoom) };
    // The frame is set once per leg; it should not follow every reroute.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, size]);
  const view = moved?.key === fitKey ? moved.view : fitted;
  const setView = (v: View) => setMoved({ key: fitKey, view: v });

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx || !size.w) return;
    const dpr = window.devicePixelRatio || 1;
    el.width = size.w * dpr;
    el.height = size.h * dpr;
    ctx.fillStyle = '#f4f4f1';
    ctx.fillRect(0, 0, el.width, el.height);
    const k = view.zoom * dpr;
    ctx.setTransform(k, 0, 0, k, el.width / 2 - view.x * k, el.height / 2 - view.y * k);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const grow = Math.max(0.75, Math.min(3, view.zoom / 75));
    const all = paths();
    for (const casing of [true, false]) {
      for (let i = all.length - 1; i >= 0; i--) {
        const s = ROAD_STYLE[i];
        if (casing && !s.casing) continue;
        ctx.strokeStyle = casing ? s.casing! : s.fill;
        ctx.lineWidth = (s.width * grow + (casing ? 1.4 : 0)) / view.zoom;
        ctx.stroke(all[i]);
      }
    }
    if (reach) {
      const side = Math.max(2.2, view.zoom * 0.035) / view.zoom;
      for (const reached of [true, false]) {
        ctx.fillStyle = reached ? REACHED : MISSED;
        for (const n of reach.nodes) {
          if (reach.minutes[n] <= reach.limit !== reached) continue;
          const { x, y } = toKm(nodePoint(n));
          ctx.fillRect(x - side / 2, y - side / 2, side, side);
        }
      }
    }
    // Fade everything outside the service zone.
    ctx.beginPath();
    ctx.rect(-50, -50, 100, 100);
    ctx.arc(0, 0, radius, 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(232, 234, 237, 0.62)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.strokeStyle = '#0b2c5d';
    ctx.lineWidth = 1.5 / view.zoom;
    ctx.stroke();
  }, [view, size, radius, reach]);

  const project = (p: LatLng) => {
    const { x, y } = toKm(p);
    return { x: size.w / 2 + (x - view.x) * view.zoom, y: size.h / 2 + (y - view.y) * view.zoom };
  };
  const line = (r: Route) => routeLine(r).map((p) => { const q = project(p); return `${q.x.toFixed(1)},${q.y.toFixed(1)}`; }).join(' ');

  const zoomBy = (factor: number) => setView({ ...view, zoom: clamp(view.zoom * factor) });
  const onPointerDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, view, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true;
    setView({ ...d.view, x: d.view.x - dx / d.view.zoom, y: d.view.y - dy / d.view.zoom });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved) return;
    const rect = box.current!.getBoundingClientRect();
    if (!onPick) {
      const near = vehicles
        .map((v) => ({ id: v.v.id, d: Math.hypot(v.at.x - (e.clientX - rect.left), v.at.y - (e.clientY - rect.top)) }))
        .sort((a, b) => a.d - b.d)[0];
      if (near && near.d < 22) onVehicle?.(near.id);
      return;
    }
    onPick(toLatLng(
      view.x + (e.clientX - rect.left - size.w / 2) / view.zoom,
      view.y + (e.clientY - rect.top - size.h / 2) / view.zoom,
    ));
  };

  const hospitalAt = project(HOSPITAL);
  const marks = posts
    ? posts.map((p) => ({ id: p.id, label: p.label, title: p.label, point: nodePoint(p.node), colour: '#0b2c5d', solid: true }))
    : shown(state, props).map((v) => {
      const down = v.status === 'BREAKDOWN' || v.status === 'MAINTENANCE';
      return {
        id: v.id, label: v.trip && !v.callId ? `${v.callSign} (returning)` : v.callSign, title: `${v.callSign}: ${vehicleStatus(v)}`,
        point: v.trip ? pointOnRoute(v.trip.route, v.trip.doneMin) : nodePoint(v.node),
        colour: down ? '#b3261e' : v.callId ? '#0b2c5d' : '#1c6b43', solid: down || !!v.callId,
      };
    });
  const vehicles = marks.map((v) => {
    const at = project(v.point);
    // Labels go on the right unless they would cover the hospital's name or run off the map.
    const coversName = Math.abs(at.y - (hospitalAt.y - 19)) < 17 && at.x < hospitalAt.x + 42 && at.x + 96 > hospitalAt.x - 42;
    const offEdge = at.x + 96 > size.w - (at.y < 105 ? 52 : 0);
    return { v, at, left: coversName || offEdge };
  });
  const pin = picked ?? (call && call.status !== 'CLOSED' && call.status !== 'HANDED_OFF' ? nodePoint(call.node) : null);
  const pinAt = pin && project(pin);
  const routes = call?.routes && ['ASSIGNED', 'TO_SCENE', 'TO_HOSPITAL'].includes(call.status) ? call.routes : null;
  // The part of the route already driven is drawn paler.
  const trip = routes && call && state.vehicles.find((v) => v.id === call.vehicleId)?.trip;
  const done = trip && trip.route.edges.length ? passedIndex(trip.route, trip.doneMin) : 0;
  const travelled = trip && trip.doneMin > 0
    ? `${line({ ...trip.route, edges: trip.route.edges.slice(0, done) })} ${(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`)(project(pointOnRoute(trip.route, trip.doneMin)))}`
    : null;
  const other = call?.plan === 'A' ? 'B' : 'A';

  // Place names, skipping any that would cover a vehicle label or another name.
  const taken = vehicles.map(({ at, left }) => ({ x0: at.x - (left ? 96 : 10), x1: at.x + (left ? 10 : 96), y0: at.y - 11, y1: at.y + 11 }));
  const labels = PLACES.filter((p) => p !== HOSPITAL).flatMap((p) => {
    const at = project(p);
    if (at.y > size.h - 50) return []; // under the legend
    const half = p.name.length * 3.3;
    const r = { x0: at.x - half, x1: at.x + half, y0: at.y + 6, y1: at.y + 22 };
    if (taken.some((t) => r.x0 < t.x1 && r.x1 > t.x0 && r.y0 < t.y1 && r.y1 > t.y0)) return [];
    taken.push(r);
    return [{ p, at }];
  });

  return (
    <div ref={box} className={`relative overflow-hidden ${className}`}>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
      <svg
        className={`absolute inset-0 h-full w-full touch-none select-none ${onPick ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
        role="img"
        aria-label="Map of the service zone with vehicles and active routes"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        {!reach && HOTSPOTS.filter((h) => h.activeIn.includes(state.mode)).map((h) => {
          const at = project(h);
          return (
            <circle key={h.id} cx={at.x} cy={at.y} r={0.25 * view.zoom} fill="#b3261e" fillOpacity="0.13" stroke="#b3261e" strokeOpacity="0.5">
              <title>{`Accident hotspot: ${h.reason}`}</title>
            </circle>
          );
        })}
        {routes && call && (
          <g fill="none" strokeLinejoin="round" strokeLinecap="round">
            <polyline points={line(routes[other])} stroke="#ffffff" strokeWidth="6" />
            <polyline points={line(routes[other])} stroke="#6d86ad" strokeWidth="3" strokeDasharray="2 6" />
            <polyline points={line(routes[call.plan])} stroke="#ffffff" strokeWidth="8" />
            <polyline points={line(routes[call.plan])} stroke="#0b2c5d" strokeWidth="5" />
            {travelled && <polyline points={travelled} stroke="#a9b8d0" strokeWidth="5" />}
          </g>
        )}
        <g fontSize="12.5" textAnchor="middle" fill="#46505d" stroke="#f4f4f1" strokeWidth="3.5" paintOrder="stroke" strokeLinejoin="round">
          {labels.map(({ p, at }) => <text key={p.id} x={at.x} y={at.y + 18}>{p.name}</text>)}
          <text x={hospitalAt.x} y={hospitalAt.y - 15} fontWeight="700" fill="#0b2c5d">{HOSPITAL.name}</text>
        </g>
        <g transform={`translate(${hospitalAt.x} ${hospitalAt.y})`}>
          <rect x="-9" y="-9" width="18" height="18" rx="2" fill="#0b2c5d" stroke="#fff" strokeWidth="1.5" />
          <path d="M-2 -6h4v4h4v4h-4v4h-4v-4h-4v-4h4z" fill="#fff" />
        </g>
        {pinAt && (
          <g transform={`translate(${pinAt.x} ${pinAt.y})`}>
            <path d="M0 0C-3-8-10-12-10-20a10 10 0 0 1 20 0C10-12 3-8 0 0z" fill="#f26522" stroke="#fff" strokeWidth="1.5" />
            <circle cy="-20" r="3.5" fill="#fff" />
          </g>
        )}
        {vehicles.map(({ v, at, left }) => {
          return (
            <g key={v.id} transform={`translate(${at.x} ${at.y})`}>
              <title>{v.title}</title>
              {v.id === focus && <circle r="15" fill="none" stroke="#f26522" strokeWidth="3" />}
              <circle r="7.5" fill={v.solid ? v.colour : '#fff'} stroke={v.solid ? '#fff' : v.colour} strokeWidth={v.solid ? 1.5 : 3} />
              <text x={left ? -12 : 12} y="4.5" textAnchor={left ? 'end' : 'start'} fontSize="12.5" fontWeight="650" fill={v.colour} stroke="#fff" strokeWidth="3.5" paintOrder="stroke" strokeLinejoin="round">{v.label}</text>
            </g>
          );
        })}
      </svg>
      <div className="absolute right-3 top-3 flex flex-col">
        <button className="btn btn-small !min-h-9 rounded-b-none" aria-label="Zoom in" onClick={() => zoomBy(1.4)}>+</button>
        <button className="btn btn-small !min-h-9 -mt-px rounded-none" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.4)}>−</button>
        <button className="btn btn-small !min-h-9 -mt-px rounded-t-none" onClick={() => setMoved(null)}>Fit</button>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap justify-between gap-x-4 bg-white/85 px-3 py-1 text-[13px] text-muted">
        <span className="flex flex-wrap gap-x-4">
          {reach ? (
            <>
              <Key colour={REACHED}>{`Within ${reach.limit} min`}</Key>
              <Key colour={MISSED}>Later</Key>
            </>
          ) : (
            <>
              <Key colour="#1c6b43" hollow>{legend[0]}</Key>
              <Key colour="#0b2c5d">{legend[1]}</Key>
              <Key colour="#b3261e">{legend[2]}</Key>
              <Key colour="#b3261e" faint>{legend[3]}</Key>
            </>
          )}
        </span>
        <span>© OpenStreetMap contributors</span>
      </div>
    </div>
  );
}

function Key({ colour, hollow, faint, children }: { colour: string; hollow?: boolean; faint?: boolean; children: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        className="size-2.5 rounded-full"
        style={{ background: hollow ? '#fff' : colour, border: hollow ? `2.5px solid ${colour}` : undefined, opacity: faint ? 0.3 : 1 }}
      />
      {children}
    </span>
  );
}
