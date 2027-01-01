import { useEffect, useRef, useState } from 'react';
import { LngLatBounds, Map as GlMap, Marker, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { HOSPITAL } from '../data/places';
import { etaMin, km, mins, vehicleStatus } from '../format';
import { bearing, nextTurn, nodePoint, passedIndex, pointOnRoute, routeLine, trafficLines } from '../map/network';
import { useSimulation } from '../simulation';
import type { Call, LatLng, Vehicle } from '../types';
import { vehicleLayer, type Model } from './vehicleLayer';

setWorkerUrl(workerUrl);

const STYLE = { day: 'https://tiles.openfreemap.org/styles/liberty', night: 'https://tiles.openfreemap.org/styles/dark' };
/** If the street map has not answered by then, the built-in map stays. */
const GIVE_UP_MS = 9000;
/** Time between clock ticks; vehicles glide over it. */
const STEP_MS = 250;
const TILT = 58;
const CHASE_TILT = 64;
const CHASE_ZOOM = 17;
/** Route colours by traffic: little, slow, very slow. */
const TRAFFIC = ['#2f7be8', '#f29a1f', '#d93025'];

type Pos = [number, number];
const pos = (p: LatLng): Pos => [p.lng, p.lat];
const feature = (points: LatLng[], level = 0) => ({ type: 'Feature' as const, properties: { level }, geometry: { type: 'LineString' as const, coordinates: points.map(pos) } });
const collection = (features: ReturnType<typeof feature>[]) => ({ type: 'FeatureCollection' as const, features });
/** Shortest way round from one bearing to another. */
const swing = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;

const where = (v: Vehicle) => (v.trip ? pointOnRoute(v.trip.route, v.trip.doneMin) : nodePoint(v.node));
/** Direction of travel, looking a little way ahead so bends are taken smoothly. */
function heading(v: Vehicle): number | null {
  if (!v.trip) return null;
  const [a, b] = [where(v), pointOnRoute(v.trip.route, Math.min(v.trip.route.min, v.trip.doneMin + 0.1))];
  return a.lat === b.lat && a.lng === b.lng ? null : bearing(a, b);
}

function tag(html: string, className: string) {
  const el = document.createElement('div');
  el.className = className;
  el.innerHTML = html;
  return el;
}

function dress(map: GlMap, night: boolean) {
  const has = (id: string) => !!map.getLayer(id);
  const firstLabel = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
  if (night) {
    // The dark style is nearly black; lift the roads and water so the streets can be read.
    const line: [string, string][] = [['highway_minor', '#39445a'], ['highway_path', '#2b3446'], ['highway_major_inner', '#56647f'], ['highway_major_subtle', '#56647f'], ['highway_motorway_inner', '#8a7440'], ['highway_motorway_subtle', '#8a7440']];
    for (const [id, colour] of line) if (has(id)) map.setPaintProperty(id, 'line-color', colour);
    for (const l of map.getStyle().layers) {
      if (l.type !== 'symbol') continue;
      map.setPaintProperty(l.id, 'text-color', '#c3cde0');
      map.setPaintProperty(l.id, 'text-halo-color', '#161c28');
      map.setPaintProperty(l.id, 'text-halo-width', 1.4);
    }
    if (has('background')) map.setPaintProperty('background', 'background-color', '#161c28');
    if (has('water')) map.setPaintProperty('water', 'fill-color', '#1c3552');
    if (has('building')) map.removeLayer('building');
    map.addLayer({
      id: 'building-3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 14,
      paint: { 'fill-extrusion-base': ['get', 'render_min_height'], 'fill-extrusion-height': ['get', 'render_height'] },
    }, firstLabel);
  }
  // Shops and bus stops crowd out the route.
  for (const id of ['poi_r20', 'poi_r7', 'poi_transit']) if (has(id)) map.setLayoutProperty(id, 'visibility', 'none');
  map.setPaintProperty('building-3d', 'fill-extrusion-color', night
    ? ['interpolate', ['linear'], ['get', 'render_height'], 0, '#2a3347', 30, '#3d4a66', 80, '#56678c']
    : ['interpolate', ['linear'], ['get', 'render_height'], 0, '#ece7dd', 20, '#d9dbe0', 60, '#aebdd2']);
  map.setPaintProperty('building-3d', 'fill-extrusion-opacity', 0.92);
  map.setLight({ anchor: 'map', position: [1.4, 210, 40], intensity: night ? 0.25 : 0.4, color: '#ffffff' });
  map.setSky(night
    ? { 'sky-color': '#0a1222', 'horizon-color': '#2b3b58', 'fog-color': '#161c28', 'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.75 }
    : { 'sky-color': '#7fb2e8', 'horizon-color': '#dfeaf5', 'fog-color': '#f1f3f5', 'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.75 });

  for (const id of ['route', 'driven']) map.addSource(id, { type: 'geojson', data: collection([]) });
  const layout = { 'line-cap': 'round' as const, 'line-join': 'round' as const };
  const width = (edge: number): ['interpolate', ['linear'], ['zoom'], ...number[]] => ['interpolate', ['linear'], ['zoom'], 12, 5 + edge, 15, 8 + edge, 18, 18 + edge * 1.5];
  map.addLayer({ id: 'route-edge', type: 'line', source: 'route', layout, paint: { 'line-color': night ? '#ffffff' : '#0b2c5d', 'line-width': width(4) } }, firstLabel);
  map.addLayer({ id: 'route', type: 'line', source: 'route', layout, paint: { 'line-color': ['match', ['get', 'level'], 2, TRAFFIC[2], 1, TRAFFIC[1], TRAFFIC[0]], 'line-width': width(0) } }, firstLabel);
  map.addLayer({ id: 'driven', type: 'line', source: 'driven', layout, paint: { 'line-color': night ? '#6d7a90' : '#b4bfcd', 'line-width': width(4.2) } }, firstLabel);
}

interface Body { model: Model; name: Marker; from: Pos; to: Pos; since: number; turnTo: number }

interface Props {
  call: Call;
  vehicles: Vehicle[];
  night: boolean;
  /** The driver's view: starts behind the ambulance and gives directions. */
  chase?: boolean;
  onReady: () => void;
  onFail: () => void;
  onVehicle?: (id: string) => void;
}

/** Tilted street map with buildings. Needs the internet; MapView falls back to its own map without it. */
export default function Map3D({ call, vehicles, night, chase = false, onReady, onFail, onVehicle }: Props) {
  const { state } = useSimulation();
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<GlMap | null>(null);
  const [follow, setFollow] = useState(chase);
  const bodies = useRef(new Map<string, Body>());
  /** What the drawing loop needs to know, without restarting it. */
  const live = useRef({ follow: chase, lead: call.vehicleId, zoom: CHASE_ZOOM, held: false });
  const report = useRef({ onReady, onFail, onVehicle });
  useEffect(() => {
    report.current = { onReady, onFail, onVehicle };
    live.current.follow = follow;
    live.current.lead = call.vehicleId;
  });

  useEffect(() => {
    let made: GlMap;
    let frame = 0;
    const known = bodies.current;
    const cam = live.current;
    const el = box.current!;
    try {
      made = new GlMap({ container: el, style: night ? STYLE.night : STYLE.day, center: pos(HOSPITAL), zoom: 13, maxPitch: 75, attributionControl: { compact: true } });
    } catch {
      report.current.onFail(); // no WebGL
      return;
    }
    const timer = setTimeout(() => report.current.onFail(), GIVE_UP_MS);
    // While following, the camera belongs to the ambulance: a drag lets go of it, a scroll changes its zoom.
    const hold = () => { cam.held = true; };
    const letGo = () => { cam.held = false; };
    const wheel = (e: WheelEvent) => {
      if (!cam.follow) return;
      e.preventDefault();
      e.stopPropagation();
      cam.zoom = Math.min(19, Math.max(13, cam.zoom - e.deltaY / 400));
    };
    el.addEventListener('pointerdown', hold);
    window.addEventListener('pointerup', letGo);
    window.addEventListener('pointercancel', letGo);
    el.addEventListener('wheel', wheel, { capture: true, passive: false });
    made.on('dragstart', () => setFollow(false));
    made.on('zoom', (e) => { if (e.originalEvent) cam.zoom = made.getZoom(); });

    made.once('load', () => {
      clearTimeout(timer);
      dress(made, night);
      const { layer, place } = vehicleLayer();
      made.addLayer(layer);
      new Marker({ element: tag('<b>+</b> PES Hospital', 'map-tag map-tag-hospital'), anchor: 'bottom' }).setLngLat(pos(HOSPITAL)).addTo(made);
      let last = performance.now();
      const draw = (now: number) => {
        frame = requestAnimationFrame(draw);
        const ease = 1 - Math.exp(-(now - last) / 350);
        last = now;
        let busy = false;
        for (const b of known.values()) {
          const t = Math.min(1, Math.max(0, (now - b.since) / STEP_MS));
          b.model.lng = b.from[0] + (b.to[0] - b.from[0]) * t;
          b.model.lat = b.from[1] + (b.to[1] - b.from[1]) * t;
          b.model.turn += swing(b.model.turn, b.turnTo) * ease;
          b.name.setLngLat([b.model.lng, b.model.lat]);
          busy ||= b.model.beacon || t < 1;
        }
        place([...known.values()].map((b) => b.model));
        const lead = cam.lead ? known.get(cam.lead) : undefined;
        if (cam.follow && !cam.held && lead) {
          made.jumpTo({
            center: [lead.model.lng, lead.model.lat],
            bearing: made.getBearing() + swing(made.getBearing(), lead.turnTo) * ease * 0.6,
            pitch: made.getPitch() + (CHASE_TILT - made.getPitch()) * ease,
            zoom: made.getZoom() + (cam.zoom - made.getZoom()) * ease,
            // Low on the screen, to show more of the road ahead.
            padding: { top: el.clientHeight * 0.3, bottom: 0, left: 0, right: 0 },
          });
        } else if (busy) made.triggerRepaint();
      };
      frame = requestAnimationFrame(draw);
      setMap(made);
      report.current.onReady();
    });
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      el.removeEventListener('pointerdown', hold);
      window.removeEventListener('pointerup', letGo);
      window.removeEventListener('pointercancel', letGo);
      el.removeEventListener('wheel', wheel, { capture: true });
      known.clear();
      made.remove();
    };
  }, [night]);

  // The patient.
  const waiting = call.status !== 'TO_HOSPITAL' && call.status !== 'AT_HOSPITAL';
  useEffect(() => {
    if (!map || !waiting) return;
    const at = pos(nodePoint(call.node));
    const ring = new Marker({ element: tag('<span></span>', 'map-pulse'), pitchAlignment: 'map' }).setLngLat(at).addTo(map);
    const pin = new Marker({ color: '#f26522', scale: 1.2 }).setLngLat(at).addTo(map);
    return () => { ring.remove(); pin.remove(); };
  }, [map, call.node, waiting]);

  const lead = vehicles.find((v) => v.id === call.vehicleId);
  const trip = lead?.trip;
  const route = trip?.route;
  useEffect(() => {
    if (map) (map.getSource('route') as GeoJSONSource).setData(collection(route ? trafficLines(route).map((l) => feature(l.points, l.level)) : []));
  }, [map, route]);
  useEffect(() => {
    if (!map) return;
    const passed = trip ? [...routeLine({ ...trip.route, edges: trip.route.edges.slice(0, passedIndex(trip.route, trip.doneMin)) }), pointOnRoute(trip.route, trip.doneMin)] : [];
    (map.getSource('driven') as GeoJSONSource).setData(collection(passed.length > 1 ? [feature(passed)] : []));
  }, [map, trip]);

  // Tell the drawing loop where each vehicle is heading.
  useEffect(() => {
    if (!map) return;
    const known = bodies.current;
    const seen = new Set(vehicles.map((v) => v.id));
    for (const [id, b] of known) {
      if (seen.has(id)) continue;
      b.name.remove();
      known.delete(id);
    }
    for (const v of vehicles) {
      const to = pos(where(v));
      let b = known.get(v.id);
      if (!b) {
        const name = tag('', 'map-tag');
        name.addEventListener('click', () => report.current.onVehicle?.(v.id));
        const turn = heading(v) ?? 0;
        b = {
          model: { id: v.id, bike: v.type === 'BIKE', lng: to[0], lat: to[1], turn, beacon: false },
          name: new Marker({ element: name, anchor: 'bottom', offset: [0, -34] }).setLngLat(to).addTo(map),
          from: to, to, since: 0, turnTo: turn,
        };
        known.set(v.id, b);
      }
      b.name.getElement().textContent = v.trip && !v.callId ? `${v.callSign} (returning)`
        : v.status === 'BREAKDOWN' || v.status === 'MAINTENANCE' ? `${v.callSign}, ${vehicleStatus(v).toLowerCase()}` : v.callSign;
      b.model.beacon = !!v.callId;
      if (b.to[0] !== to[0] || b.to[1] !== to[1]) Object.assign(b, { from: [b.model.lng, b.model.lat], to, since: performance.now() });
      b.turnTo = heading(v) ?? b.turnTo;
    }
    map.triggerRepaint();
  }, [map, vehicles]);

  // Overview: frame the whole route once per leg.
  const leg = `${call.id}/${call.status === 'TO_HOSPITAL'}/${call.vehicleId}`;
  const frameRoute = () => {
    if (!map) return;
    const points = [nodePoint(call.node), ...(route ? routeLine(route) : []), ...(waiting ? [] : [HOSPITAL])];
    const bounds = points.reduce((b, p) => b.extend(pos(p)), new LngLatBounds(pos(points[0]), pos(points[0])));
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    map.fitBounds(bounds, {
      padding: { top: Math.min(120, h * 0.27), bottom: Math.min(70, h * 0.2), left: Math.min(80, w * 0.14), right: Math.min(80, w * 0.14) },
      pitch: TILT, bearing: points.length > 1 ? bearing(points[0], points[points.length - 1]) : 0, maxZoom: 16.5, duration: 2200,
    });
  };
  useEffect(() => {
    if (!follow) frameRoute();
    // Only a new leg, or leaving the chase view by button, moves the camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, leg]);

  const zoomBy = (d: number) => {
    live.current.zoom = Math.min(19, Math.max(13, live.current.zoom + d));
    if (!follow) map?.easeTo({ zoom: map.getZoom() + d, duration: 300 });
  };
  const eta = etaMin(state, call);
  const turn = chase && trip ? nextTurn(trip.route, trip.doneMin) : null;
  const left = trip ? trip.route.km * (1 - trip.doneMin / (trip.route.min || 1)) : 0;
  const away = turn && (turn.metres >= 1000 ? `${(turn.metres / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(turn.metres / 10) * 10)} m`);

  return (
    <div className="absolute inset-0">
      <div ref={box} className="h-full w-full" />
      {turn && (
        <div className="absolute left-1/2 top-3 flex max-w-[calc(100%-230px)] -translate-x-1/2 items-center gap-3 rounded bg-navy px-4 py-2 text-white shadow-lg">
          <span aria-hidden="true" className="text-[30px] font-bold leading-none">{turn.side === 'left' ? '↰' : turn.side === 'right' ? '↱' : '⚑'}</span>
          <span className="leading-tight">
            <strong className="block text-[20px]">{away}</strong>
            <span className="text-[15px]">{turn.side === 'arrive' ? (waiting ? 'Patient ahead' : 'Hospital ahead') : `Turn ${turn.side}${turn.road ? `, ${turn.road}` : ''}`}</span>
          </span>
        </div>
      )}
      <div className="absolute right-3 top-3 flex flex-col">
        <button className="btn btn-small !min-h-9 rounded-b-none" aria-label="Zoom in" onClick={() => zoomBy(1)}>+</button>
        <button className="btn btn-small !min-h-9 -mt-px rounded-t-none" aria-label="Zoom out" onClick={() => zoomBy(-1)}>−</button>
      </div>
      <div className="absolute bottom-11 left-3 flex flex-wrap-reverse items-center gap-1.5 sm:bottom-3">
        <div className="flex gap-1.5">
        <button className={`btn btn-small ${follow ? 'btn-main' : ''}`} aria-pressed={follow} onClick={() => { live.current.zoom = CHASE_ZOOM; setFollow(true); }}>Follow ambulance</button>
        <button className={`btn btn-small ${follow ? '' : 'btn-main'}`} aria-pressed={!follow} onClick={() => { live.current.follow = false; setFollow(false); frameRoute(); }}>Whole route</button>
        </div>
        <div className="hidden w-full gap-1.5 sm:flex">
        {eta !== null && trip && <span className="rounded bg-white px-2.5 py-1 text-[14px] shadow"><strong>{mins(eta)}</strong>, {km(Math.max(0, left))} left</span>}
        <span className="flex items-center gap-2.5 rounded bg-white px-2.5 py-1 text-[13px] shadow" title="Estimated by the app, not live traffic">
          {['Clear', 'Slow', 'Very slow'].map((word, i) => (
            <span key={word} className="flex items-center gap-1"><span className="h-1.5 w-4 rounded-full" style={{ background: TRAFFIC[i] }} />{word}</span>
          ))}
          <span className="text-muted">(estimated)</span>
        </span>
        </div>
      </div>
    </div>
  );
}
