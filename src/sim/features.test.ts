import { describe, expect, it } from 'vitest';
import { initialState } from '../data/seed';
import { WORDS } from '../i18n';
import { readRequest, shareState } from '../phone/protocol';
import { homeNode, share, soonestArrival, suggestParking, zoneNodes } from './coverage';
import { reducer } from './state';
import { makeCalls, runStudy, type Strategy, type StudyResult } from './study';

const start = (withCall = false) => initialState(1_800_000_000_000, withCall);
const units = start().vehicles.filter((v) => v.type !== 'BIKE');

describe('crash with several patients', () => {
  it('gives the free ambulances to the most urgent', () => {
    const s = reducer(start(true), { type: 'crash', actor: 'test', place: 'SINGASANDRA' });
    const calls = s.calls.filter((c) => c.incident === 'I-1');
    expect(calls).toHaveLength(6);
    const sent = calls.filter((c) => c.vehicleId);
    expect(new Set(sent.map((c) => c.vehicleId)).size).toBe(sent.length);
    expect(sent.length).toBeGreaterThan(0);
    for (const c of calls) expect(Boolean(c.vehicleId)).toBe(c.status !== 'HANDED_OFF');
    // Nobody gets an ambulance while someone more urgent goes without.
    const urgency = { RED: 0, ORANGE: 1, GREEN: 2 };
    const without = calls.filter((c) => !c.vehicleId).map((c) => urgency[c.triage]);
    expect(Math.max(...sent.map((c) => urgency[c.triage]))).toBeLessThanOrEqual(Math.min(...without));
    expect(sent).toHaveLength(4);
    expect(s.notice!.text).toContain(`${sent.length} of 6`);
  });
});

describe('waiting places', () => {
  it('suggests places that reach more of the zone', () => {
    const s = start();
    const { homes } = suggestParking(s.vehicles, 'RUSH', s.settings, 10);
    const zone = zoneNodes(s.settings.radiusKm);
    const reached = (home: (v: (typeof units)[number]) => string) =>
      share(soonestArrival(units.map((v) => ({ home: home(v), turnoutSec: v.turnoutSec })), 'RUSH', s.settings), zone, 10);
    expect(reached((v) => homes[v.id])).toBeGreaterThan(reached((v) => v.home) + 0.05);
  });
  it('moves free ambulances and leaves busy ones on their call', () => {
    let s = start(true);
    const busy = s.calls[0].vehicleId!;
    const trip = s.vehicles.find((v) => v.id === busy)!.trip;
    const homes = Object.fromEntries(units.map((v) => [v.id, 'BEGUR']));
    s = reducer(s, { type: 'setHomes', actor: 'test', homes });
    expect(s.vehicles.find((v) => v.id === busy)!.trip).toBe(trip);
    for (let i = 0; i < 3600; i++) s = reducer(s, { type: 'tick', actor: 'Clock', ms: 1000 });
    for (const v of s.vehicles.filter((x) => x.type !== 'BIKE' && x.id !== busy)) expect(v.node).toBe(homeNode('BEGUR'));
  });
});

describe('comparison', () => {
  const finish = (strategy: Strategy, seed = 3): StudyResult => {
    const job = runStudy(start(), makeCalls(40, 2, 5, seed), strategy, 'RUSH');
    for (;;) {
      const step = job.next();
      if (step.done) return step.value;
    }
  };
  it('is repeatable, and spreading out beats waiting at the hospital', () => {
    const hospital = finish({ id: 'h', homes: Object.fromEntries(units.map((v) => [v.id, 'HOSPITAL'])), choose: 'basic' });
    const spread = finish({ id: 's', homes: {}, choose: 'dispatcher' });
    expect(finish({ id: 's', homes: {}, choose: 'dispatcher' })).toEqual(spread);
    expect(spread.response).toHaveLength(40);
    expect(Math.min(...spread.response)).toBeGreaterThan(0);
    expect(spread.mean).toBeLessThan(hospital.mean);
  });
  it('draws calls at about the requested rate', () => {
    const calls = makeCalls(2000, 2, 5, 9);
    expect(calls.at(-1)!.at / 60).toBeGreaterThan(900);
    expect(calls.at(-1)!.at / 60).toBeLessThan(1100);
  });
});

describe('phones', () => {
  const good = { node: 10, triage: 'RED', complaint: ' Fell  down ', patient: { name: 'A'.repeat(200), age: 20, aadhaar: '123412341234' }, screening: { infant: 'yes' }, incident: 'I-9', callerId: 'x' };
  it('keeps only what a request needs', () => {
    const r = readRequest('abc', good)!;
    expect(r.callerId).toBe('phone:abc');
    expect(r.complaint).toBe('Fell down');
    expect(r.patient.name).toHaveLength(40);
    expect(r.patient.aadhaar).toBe('');
    expect(r.screening.infant).toBe(false);
    expect(r.incident).toBeUndefined();
  });
  it('rejects nonsense', () => {
    for (const bad of [null, 'x', {}, { ...good, node: -1 }, { ...good, node: 1.5 }, { ...good, node: 1e9 }, { ...good, triage: 'BLUE' }, { ...good, complaint: ' ' }]) {
      expect(readRequest('abc', bad)).toBeNull();
    }
  });
  it('shares only phone calls, without identity numbers', () => {
    const s = reducer(start(true), { type: 'createCall', actor: 'Phone', input: readRequest('abc', good)! });
    const shared = shareState(s);
    expect(Object.keys(shared.calls)).toEqual(['abc']);
    const text = JSON.stringify(shared);
    expect(text).not.toContain('XXXX-XXXX');
    expect(text).not.toContain('Patient 1');
  });
});

it('translates every text', () => {
  const shape = (v: unknown): unknown => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v);
  const { reason: _en, ...en } = WORDS.en;
  for (const lang of ['kn', 'hi'] as const) {
    const { reason, ...rest } = WORDS[lang];
    expect(shape(rest)).toEqual(shape(en));
    expect(Object.keys(reason!)).toHaveLength(6);
  }
});
