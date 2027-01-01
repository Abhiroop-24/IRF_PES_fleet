import type { Hotspot, LatLng, Place } from '../types';

// Coordinates are from OpenStreetMap. The hospital must match HUB in scripts/build-network.mjs.
export const HOSPITAL: Place = { id: 'HOSPITAL', name: 'PES Hospital', lat: 12.8628, lng: 77.6663, staging: true };

export const PLACES: Place[] = [
  HOSPITAL,
  { id: 'KONAPPANA', name: 'Konappana Agrahara', lat: 12.8541, lng: 77.6661, staging: true },
  { id: 'INFOSYS', name: 'Infosys Gate 1', lat: 12.8456, lng: 77.6634, staging: true },
  { id: 'VELANKANI', name: 'Velankani Drive', lat: 12.8512, lng: 77.6578 },
  { id: 'DODDATHOGURU', name: 'Doddathoguru', lat: 12.8529, lng: 77.6556 },
  { id: 'WIPRO', name: 'Wipro Gate', lat: 12.8385, lng: 77.6586 },
  { id: 'NEELADRI', name: 'Neeladri Nagar', lat: 12.8415, lng: 77.648 },
  { id: 'HUSKUR_ROAD', name: 'Huskur Road Metro', lat: 12.8392, lng: 77.6774, staging: true },
  { id: 'HEBBAGODI', name: 'Hebbagodi Metro', lat: 12.829, lng: 77.6814 },
  { id: 'HOSA_ROAD', name: 'Hosa Road Junction', lat: 12.8707, lng: 77.6529, staging: true },
  { id: 'SINGASANDRA', name: 'Singasandra Metro', lat: 12.8808, lng: 77.6448 },
  { id: 'KUDLU_GATE', name: 'Kudlu Gate', lat: 12.8896, lng: 77.6395, staging: true },
  { id: 'KUDLU', name: 'Kudlu', lat: 12.8889, lng: 77.6556 },
  { id: 'CHOODASANDRA', name: 'Choodasandra Circle', lat: 12.8885, lng: 77.673 },
  { id: 'KASAVANAHALLI', name: 'Kasavanahalli', lat: 12.8978, lng: 77.6745 },
  { id: 'HARALUR', name: 'Haralur', lat: 12.9045, lng: 77.6654 },
  { id: 'HUSKUR', name: 'Huskur', lat: 12.8608, lng: 77.7071 },
  { id: 'BEGUR', name: 'Begur', lat: 12.8739, lng: 77.6258 },
  { id: 'BOMMASANDRA', name: 'Bommasandra Metro', lat: 12.8194, lng: 77.6883 },
  { id: 'HSR', name: 'HSR Layout Sector 2', lat: 12.9089, lng: 77.6483 },
];

export const placeById = (id: string) => PLACES.find((p) => p.id === id) ?? HOSPITAL;

/** Names a point after the closest landmark. */
export function describePlace(at: LatLng): string {
  const [near, d] = PLACES.map((p): [Place, number] => [p, Math.hypot((p.lat - at.lat) * 110.57, (p.lng - at.lng) * 108.5)])
    .sort((a, b) => a[1] - b[1])[0];
  return d < 0.15 ? near.name : `${d < 1 ? `${Math.round(d * 10) * 100} m` : `${d.toFixed(1)} km`} from ${near.name}`;
}

// Placeholders picked from the road layout, not from crash records.
// Replace with Bengaluru Traffic Police data before drawing conclusions from them.
export const HOTSPOTS: Hotspot[] = [
  { id: 'HOSA_ROAD', name: 'Hosa Road Junction', lat: 12.8707, lng: 77.6529, activeIn: ['NORMAL', 'RUSH', 'LATE_NIGHT'], reason: 'Hosa Road meets Hosur Road beside a metro station' },
  { id: 'KONAPPANA', name: 'Konappana Agrahara', lat: 12.8541, lng: 77.6661, activeIn: ['RUSH'], reason: 'Main turning into Electronic City Phase 1' },
  { id: 'WIPRO', name: 'Wipro Gate', lat: 12.8385, lng: 77.6586, activeIn: ['RUSH'], reason: 'Office traffic at shift changes' },
  { id: 'KUDLU_GATE', name: 'Kudlu Gate', lat: 12.8896, lng: 77.6395, activeIn: ['RUSH', 'LATE_NIGHT'], reason: 'Cross traffic joining Hosur Road' },
];
