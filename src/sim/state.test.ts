import { describe, expect, it } from 'vitest';
import { initialState } from '../data/seed';
import { CALLER_PROFILE } from '../data/seed';
import { placeById } from '../data/places';
import { nearestNode, overlap, planRoutes } from '../map/network';
import type { State, Triage } from '../types';
import { TARGET_MIN, zoneKm } from './dispatch';
import { firstBrokenEntry } from './log';
import { reducer, type Action, type CallInput } from './state';

type Plain<T> = T extends unknown ? Omit<T, 'actor'> : never;
const act = (s: State, a: Plain<Action>) => reducer(s, { ...a, actor: 'test' } as Action);
const run = (s: State, until: (s: State) => boolean, maxMin = 60) => {
  for (let i = 0; i < maxMin * 60 && !until(s); i++) s = act(s, { type: 'tick', ms: 1000 });
  expect(until(s)).toBe(true);
  return s;
};
const start = () => initialState(1_800_000_000_000);
const book = (s: State, placeId: string, triage: Triage = 'ORANGE', screening: Partial<CallInput['screening']> = {}) =>
  act(s, {
    type: 'createCall',
    input: {
      callerId: 'x', patient: CALLER_PROFILE, triage, complaint: 'test', place: placeId,
      node: nearestNode(placeById(placeId)),
      screening: { infant: false, childbirth: false, ventilator: false, ...screening },
    },
  });
const seeded = (s: State) => s.calls.find((c) => c.id === 'C-001')!;
const vehicle = (s: State, id: string | null) => s.vehicles.find((v) => v.id === id)!;

describe('a call from request to handover', () => {
  it('stamps T0 to T5 in order, from events', () => {
    let s = start();
    expect(seeded(s).status).toBe('ASSIGNED');
    expect(seeded(s).times.t2).toBeUndefined();
    expect(seeded(s).vitals).toHaveLength(0);
    s = run(s, (x) => seeded(x).status === 'ON_SCENE');
    const { t1, t2, t3 } = seeded(s).times;
    expect((t2! - t1!) / 1000).toBeCloseTo(vehicle(s, seeded(s).vehicleId).turnoutSec, 0);
    expect(Math.abs(t3! - seeded(s).promisedAt!)).toBeLessThan(5000);
    s = act(s, { type: 'leaveScene', callId: 'C-001' });
    s = run(s, (x) => seeded(x).status === 'AT_HOSPITAL');
    s = act(s, { type: 'tick', ms: 90_000 });
    const unit = seeded(s).vehicleId;
    s = act(s, { type: 'confirmHandover', callId: 'C-001' });
    const t = seeded(s).times;
    expect(t.t5! - t.t4!).toBe(90_000);
    expect(t.t4!).toBeGreaterThan(t.t3!);
    expect(vehicle(s, unit).status).toBe('AVAILABLE');
    s = run(s, (x) => !vehicle(x, unit).trip);
    expect(vehicle(s, unit).node).toBe(nearestNode(placeById(vehicle(s, unit).home)));
  });

  it('ignores a handover before the patient has arrived', () => {
    const s = start();
    expect(act(s, { type: 'confirmHandover', callId: 'C-001' })).toBe(s);
  });
});

describe('handing off to 108/112', () => {
  it('outside the zone', () => {
    const s = book(start(), 'BOMMASANDRA');
    expect(s.calls[0].status).toBe('HANDED_OFF');
    expect(s.calls[0].handoffReason).toMatch(/outside/);
  });
  it('excluded patients', () => {
    expect(book(start(), 'SINGASANDRA', 'RED', { infant: true }).calls[0].handoffReason).toMatch(/12 months/);
  });
  it('but not for being late: the quickest unit still goes', () => {
    const s = book(start(), 'HARALUR', 'RED');
    const call = s.calls[0];
    expect(call.status).toBe('ASSIGNED');
    expect((call.promisedAt! - s.now) / 60_000).toBeGreaterThan(TARGET_MIN.RED);
    expect(s.log.some((e) => e.text.includes('past the 8 min target'))).toBe(true);
  });
  it('when every unit is out', () => {
    let s = start();
    for (const v of s.vehicles) if (v.status === 'AVAILABLE') s = act(s, { type: 'toggleMaintenance', vehicleId: v.id });
    expect(book(s, 'SINGASANDRA').calls[0].handoffReason).toBe('No PES unit is free.');
  });
});

describe('failover', () => {
  it('replaces a broken vehicle and keeps T0', () => {
    let s = run(start(), (x) => seeded(x).status === 'TO_SCENE');
    const before = seeded(s);
    s = act(s, { type: 'breakdown', vehicleId: before.vehicleId!, reason: 'Engine fault' });
    expect(vehicle(s, before.vehicleId).status).toBe('BREAKDOWN');
    expect(seeded(s).vehicleId).not.toBe(before.vehicleId);
    expect(seeded(s).times.t0).toBe(before.times.t0);
    run(s, (x) => seeded(x).status === 'ON_SCENE');
  });
  it('sends the backup to the stranded vehicle when a patient is on board', () => {
    let s = run(start(), (x) => seeded(x).status === 'ON_SCENE');
    const scene = seeded(s).node;
    s = act(s, { type: 'leaveScene', callId: 'C-001' });
    for (let i = 0; i < 90; i++) s = act(s, { type: 'tick', ms: 1000 });
    s = act(s, { type: 'breakdown', vehicleId: seeded(s).vehicleId!, reason: 'Flat tyre' });
    expect(seeded(s).node).not.toBe(scene);
    expect(seeded(s).status).toBe('ASSIGNED');
  });
  it('charges a partner backup only for its own time', () => {
    let s = start();
    for (let i = 0; i < 300; i++) s = act(s, { type: 'tick', ms: 1000 });
    for (const v of s.vehicles) if (v.status === 'AVAILABLE' && v.ownership !== 'PARTNER') s = act(s, { type: 'toggleMaintenance', vehicleId: v.id });
    s = act(s, { type: 'breakdown', vehicleId: seeded(s).vehicleId!, reason: 'Engine fault' });
    expect(vehicle(s, seeded(s).vehicleId).ownership).toBe('PARTNER');
    const given = seeded(s).failovers.at(-1)!.at;
    expect(given).toBeGreaterThan(seeded(s).times.t0);
    s = run(s, (x) => seeded(x).status === 'ON_SCENE');
    const late = Math.floor((seeded(s).times.t3! - given) / 60_000 - TARGET_MIN.RED);
    expect(s.penalties.reduce((sum, p) => sum + p.rupees, 0)).toBe(Math.max(0, late) * 20);
  });
  it('hands off when there is no backup', () => {
    let s = start();
    for (const v of s.vehicles) if (v.status === 'AVAILABLE') s = act(s, { type: 'toggleMaintenance', vehicleId: v.id });
    s = act(s, { type: 'breakdown', vehicleId: seeded(s).vehicleId!, reason: 'Engine fault' });
    expect(seeded(s).status).toBe('HANDED_OFF');
  });
});

describe('dispatch gates', () => {
  it('never sends a unit whose paramedic is off duty or whose GPS is lost', () => {
    let s = start();
    s = act(s, { type: 'toggleDuty', paramedicId: 'PRM-02' });
    s = act(s, { type: 'toggleGps', vehicleId: 'AMB-03' });
    s = book(s, 'KONAPPANA', 'GREEN');
    expect(['AMB-02', 'AMB-03']).not.toContain(s.calls[0].vehicleId);
  });
  it('keeps a paramedic on duty while on a call', () => {
    const s = act(start(), { type: 'toggleDuty', paramedicId: vehicle(start(), seeded(start()).vehicleId).paramedicId! });
    expect(s.paramedics.every((p) => p.onDuty)).toBe(true);
  });
});

describe('routing', () => {
  const { settings } = start();
  const [from, to] = [nearestNode(placeById('HOSPITAL')), nearestNode(placeById('SINGASANDRA'))];
  it('A is never slower than B, and B is a different road', () => {
    const r = planRoutes(from, to, 'RUSH', settings);
    expect(r.A.min).toBeLessThanOrEqual(r.B.min);
    expect(overlap(r)).toBeLessThan(0.6);
    expect(r.A.km).toBeGreaterThan(zoneKm(to));
  });
  it('rush hour is slower than normal', () => {
    expect(planRoutes(from, to, 'RUSH', settings).A.min).toBeGreaterThan(planRoutes(from, to, 'NORMAL', settings).A.min);
  });
});

it('detects an edited log entry', () => {
  const { log } = start();
  expect(firstBrokenEntry(log)).toBeNull();
  const edited = log.map((e, i) => (i === 1 ? { ...e, text: 'edited' } : e));
  expect(firstBrokenEntry(edited)).toBe(log[1].id);
});
