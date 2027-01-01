import { useEffect, useRef, useState } from 'react';
import { placeById } from '../data/places';
import { CHEST_PAIN_PATIENT, initialState } from '../data/seed';
import { duration, etaMin, mins } from '../format';
import { nearestNode } from '../map/network';
import type { Action } from '../sim/state';
import { TARGET_MIN } from '../sim/dispatch';
import { useSimulation, type ControlTab } from '../simulation';
import type { Call, State } from '../types';

const CALLER = 'PES-PAT-101';
const CONTROL = 'PES-ADM-01';
const ED = 'PES-DOC-01';
const callOf = (s: State) => s.calls.find((c) => c.callerId === CALLER);
const unit = (s: State, c: Call | undefined) => s.vehicles.find((v) => v.id === c?.vehicleId)?.callSign ?? 'The ambulance';

interface Step {
  account: string;
  tab?: ControlTab;
  /** Clock speed. 0 holds the simulation still while the audience reads. */
  speed: number;
  readSec: number;
  text: (s: State) => string;
  enter?: (s: State, run: (a: Action) => void) => void;
  /** The step also waits for this. */
  until?: (s: State) => boolean;
}

const STEPS: Step[] = [
  {
    account: CALLER, speed: 0, readSec: 9,
    text: () => 'Rush hour in Electronic City. A 49-year-old has severe chest pain at Neeladri Nagar. A neighbour opens the app to call for help.',
    enter: (_, run) => run({ type: 'reset', actor: 'System', state: initialState(Date.now(), false) }),
  },
  {
    account: CALLER, speed: 1, readSec: 9,
    text: (s) => `The caller sends the request. ${unit(s, callOf(s))} is assigned at once, and the caller can follow it on the map.`,
    enter: (_, run) => {
      const place = placeById('NEELADRI');
      run({
        type: 'createCall', actor: 'Dispatcher',
        input: {
          callerId: CALLER, patient: CHEST_PAIN_PATIENT, triage: 'RED', complaint: 'Severe chest pain, sweating',
          node: nearestNode(place), place: place.name, screening: { infant: false, childbirth: false, ventilator: false },
        },
      });
    },
  },
  {
    account: CONTROL, tab: 'Live', speed: 10, readSec: 12,
    text: () => `The control room sees the same call. A critical patient should be reached within ${TARGET_MIN.RED} minutes. The solid line is the fastest route, the dotted line is the backup route.`,
    until: (s) => callOf(s)?.status === 'TO_SCENE',
  },
  {
    account: CONTROL, tab: 'Live', speed: 1, readSec: 13,
    text: (s) => {
      const c = callOf(s);
      const f = c?.failovers[0];
      return `${f?.from ?? 'The ambulance'} breaks down on the way. The system picks the quickest free one, ${f?.to ?? 'another'}, without anyone phoning around. It is ${mins((c && etaMin(s, c)) ?? 0)} away, so the delay is flagged.`;
    },
    enter: (s, run) => {
      const id = callOf(s)?.vehicleId;
      if (id) run({ type: 'breakdown', actor: 'Driver 1', vehicleId: id, reason: 'Engine fault' });
    },
  },
  {
    account: CALLER, speed: 60, readSec: 6,
    text: (s) => `The caller is told about the change. The clock is sped up until ${unit(s, callOf(s))} arrives.`,
    until: (s) => callOf(s)?.status === 'ON_SCENE',
  },
  {
    account: ED, speed: 10, readSec: 12,
    text: () => 'The crew is with the patient. The emergency department already sees the heart rate, oxygen level and allergies, and gets a bed ready.',
    enter: (s, run) => {
      const id = callOf(s)?.id;
      if (id) run({ type: 'setReadiness', actor: 'Doctor 1', callId: id, patch: { bed: true, team: true } });
    },
  },
  {
    account: CONTROL, tab: 'Live', speed: 60, readSec: 6,
    text: (s) => `${unit(s, callOf(s))} takes the patient to PES Hospital.`,
    enter: (s, run) => {
      const id = callOf(s)?.id;
      if (id) run({ type: 'leaveScene', actor: 'Paramedic', callId: id });
    },
    until: (s) => callOf(s)?.status === 'AT_HOSPITAL',
  },
  {
    account: ED, speed: 1, readSec: 10,
    text: (s) => {
      const t = callOf(s)?.times;
      return `The hospital signs for the patient and the call is closed. From request to arrival at the patient took ${t?.t3 ? duration(t.t3 - t.t0) : '–'}, with the breakdown.`;
    },
    enter: (s, run) => {
      const id = callOf(s)?.id;
      if (id) run({ type: 'confirmHandover', actor: 'Doctor 1', callId: id });
    },
  },
  {
    account: CONTROL, tab: 'Parking', speed: 1, readSec: 13,
    text: () => 'Where ambulances wait matters. Blue junctions are reached within 10 minutes, orange ones are not. Left is today’s layout, right is the one the app suggests.',
  },
  {
    account: CONTROL, tab: 'Compare', speed: 1, readSec: 0,
    text: () => 'Does it help? The same 500 simulated calls are run with every ambulance at the hospital, then spread out, then in the suggested places.',
  },
];

/** Plays one call through every screen with a caption for each step. */
export function GuidedDemo() {
  const { state, run, signIn, setTab, setSpeed, setGuided } = useSimulation();
  const [at, setAt] = useState(-1);
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const entered = useRef(-1);
  const step = STEPS[at];
  const last = at === STEPS.length - 1;
  const arrived = !step?.until || step.until(state);

  const go = (n: number) => {
    if (entered.current === n) return; // a step's actions must run once
    entered.current = n;
    const next = STEPS[n];
    signIn(next.account);
    if (next.tab) setTab(next.tab);
    next.enter?.(state, run);
    setSpeed(next.speed);
    setPaused(false);
    setElapsed(0);
    setAt(n);
    document.getElementById('screen')?.scrollTo(0, 0);
  };
  const ready = at < 0 || (!last && !paused && arrived && elapsed >= step.readSec);
  useEffect(() => {
    if (ready) go(at + 1);
    // Runs when a step is finished; `go` is recreated on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, at]);

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => setElapsed((e) => e + 0.25), 250);
    return () => clearInterval(timer);
  }, [paused]);

  if (!step) return null;
  const stop = () => {
    setGuided(false);
    setSpeed(10);
  };
  return (
    <section aria-label="Guided demo" className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b-[3px] border-orange bg-navy-soft px-5 py-3">
      <p className="min-w-[280px] flex-1 text-[20px] leading-snug" aria-live="polite">
        <span className="mr-2 text-[15px] text-muted">{at + 1} of {STEPS.length}</span>
        {step.text(state)}
      </p>
      <div className="flex gap-2">
        {!last && <button className="btn" onClick={() => { setSpeed(paused ? step.speed : 0); setPaused(!paused); }}>{paused ? 'Resume' : 'Pause'}</button>}
        {!last && <button className="btn" disabled={!arrived} onClick={() => go(at + 1)}>{arrived ? 'Next' : 'Driving…'}</button>}
        <button className={`btn ${last ? 'btn-main' : ''}`} onClick={stop}>{last ? 'Finish' : 'Stop'}</button>
      </div>
    </section>
  );
}
