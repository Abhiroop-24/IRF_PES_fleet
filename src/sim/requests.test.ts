import { expect, it } from 'vitest';
import { PLACES } from '../data/places';
import { CALLER_PROFILE, initialState } from '../data/seed';
import { nearestNode } from '../map/network';
import type { State, TrafficMode, Triage } from '../types';
import { zoneKm } from './dispatch';
import { reducer } from './state';

const inZone = PLACES.filter((p) => zoneKm(nearestNode(p)) <= 5);
const ask = (s: State, place: (typeof PLACES)[number], triage: Triage) =>
  reducer(s, {
    type: 'createCall', actor: 'Caller 1',
    input: {
      callerId: 'PES-PAT-101', patient: CALLER_PROFILE, triage, complaint: 'Fall', place: place.name, node: nearestNode(place),
      screening: { infant: false, childbirth: false, ventilator: false },
    },
  });

it('sends an ambulance to every landmark, priority and traffic level', () => {
  for (const mode of ['NORMAL', 'RUSH', 'LATE_NIGHT'] as TrafficMode[]) {
    const s = reducer(initialState(1e12), { type: 'setMode', actor: 'x', mode });
    for (const p of inZone) for (const t of ['RED', 'ORANGE', 'GREEN'] as Triage[]) expect(ask(s, p, t).calls[0].vehicleId, `${p.name} ${t} ${mode}`).toBeTruthy();
  }
});

it('keeps serving callers when nobody presses the crew buttons', () => {
  let s = initialState(1e12);
  const refused: string[] = [];
  for (let i = 0; i < 60; i++) {
    s = ask(s, inZone[(i * 7) % inZone.length], 'ORANGE');
    if (!s.calls[0].vehicleId) refused.push(`${i}: ${s.calls[0].handoffReason} ${s.vehicles.map((v) => v.status)}`);
    for (let k = 0; k < 1800; k++) s = reducer(s, { type: 'tick', actor: 'Clock', ms: 1000 });
  }
  expect(refused).toEqual([]);
  expect(s.calls.slice(5).every((c) => c.status === 'CLOSED')).toBe(true);
}, 30000);
