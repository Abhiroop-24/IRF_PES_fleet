import { useState } from 'react';
import { CallTimes, RouteChoice, TargetBar, TriageTag } from '../../components/call';
import { MapView } from '../../components/MapView';
import { placeById } from '../../data/places';
import { StatusDot } from '../../components/StatusDot';
import { against, arrival, CALL_STATUS, clock, etaMin, km, mins, patientLine, VEHICLE_STATUS } from '../../format';
import { PHONE } from '../../phone/protocol';
import { blockedReason, TARGET_MIN } from '../../sim/dispatch';
import { isOpen } from '../../sim/state';
import { useSimulation } from '../../simulation';
import type { Call } from '../../types';

export function Live() {
  const { state } = useSimulation();
  const [chosen, setChosen] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  // Most urgent first; the newest first among equals.
  const open = state.calls.filter(isOpen).sort((a, b) => TARGET_MIN[a.triage] - TARGET_MIN[b.triage]);
  const call = state.calls.find((c) => c.id === chosen) ?? open[0] ?? state.calls[0] ?? null;
  const past = state.calls.filter((c) => !isOpen(c));

  const choose = (id: string) => { setChosen(id); setFocus(null); };
  const vehicle = (id: string) => {
    setFocus(id === focus ? null : id);
    const on = state.vehicles.find((v) => v.id === id)?.callId;
    if (on) setChosen(on);
  };

  return (
    <div className="grid flex-1 lg:min-h-0 lg:grid-cols-[270px_minmax(0,1fr)_330px] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[290px_minmax(0,1fr)_370px]">
      <section className="order-1 border-line bg-wash px-4 py-4 lg:overflow-y-auto lg:border-r" aria-label="Calls and vehicles">
        <CallList title="Open calls" calls={open} empty="No open calls." current={call?.id} onChoose={choose} />
        <VehicleList focus={focus} onChoose={vehicle} />
        <CrashButton />
        {past.length > 0 && <CallList title="Past calls" calls={past} current={call?.id} onChoose={choose} />}
      </section>
      <MapView call={call} focus={focus} onVehicle={vehicle} className="order-2 h-[380px] lg:h-auto" />
      <section className="order-3 border-line px-5 py-4 lg:overflow-y-auto lg:border-l" aria-label="Selected call">
        {call ? <CallDetail key={call.id} call={call} /> : <p className="text-muted">Calls appear here as they come in.</p>}
      </section>
    </div>
  );
}

const CRASH_SITES = ['SINGASANDRA', 'HOSA_ROAD', 'KONAPPANA', 'HUSKUR_ROAD'];

function CrashButton() {
  const { act } = useSimulation();
  const [place, setPlace] = useState(CRASH_SITES[0]);
  return (
    <details className="box mb-6 px-3 py-2">
      <summary className="font-semibold">Simulate a crash</summary>
      <p className="mt-2 text-[14px] text-muted">Six patients at once on Hosur Road. The most urgent get first choice of ambulance.</p>
      <label className="mt-2 block">
        <span className="sr-only">Place</span>
        <select className="input" value={place} onChange={(e) => setPlace(e.target.value)}>
          {CRASH_SITES.map((id) => <option key={id} value={id}>{placeById(id).name}</option>)}
        </select>
      </label>
      <button className="btn btn-danger mt-2 w-full" onClick={() => act({ type: 'crash', place })}>Start crash</button>
    </details>
  );
}

function CallList({ title, calls, empty, current, onChoose }: {
  title: string; calls: Call[]; empty?: string; current?: string; onChoose: (id: string) => void;
}) {
  const { state } = useSimulation();
  return (
    <div className="mb-6">
      <h2 className="mb-2">{title} {calls.length > 0 && <span className="font-normal text-muted">{calls.length}</span>}</h2>
      {!calls.length && <p className="text-muted">{empty}</p>}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
        {calls.map((c) => {
          const a = isOpen(c) ? arrival(state, c) : null;
          const verdict = a && against(a);
          return (
            <button key={c.id} className="choice bg-white" aria-pressed={c.id === current} onClick={() => onChoose(c.id)}>
              <span className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 font-semibold">{c.place}</span>
                <TriageTag triage={c.triage} />
              </span>
              <span className="flex justify-between gap-2 text-[14px]">
                <span className="text-muted">{CALL_STATUS[c.status]}</span>
                {verdict && <strong className={`whitespace-nowrap ${verdict.late ? 'text-red' : 'text-green'}`}>{verdict.text}</strong>}
              </span>
              <span className="text-[14px] text-muted">
                {c.id}{c.incident && `, crash ${c.incident}`}{c.callerId.startsWith(PHONE) && ', by phone'}, {clock(c.times.t0).slice(0, 5)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function CallDetail({ call }: { call: Call }) {
  const { state, act } = useSimulation();
  const vehicle = state.vehicles.find((v) => v.id === call.vehicleId);
  const bike = state.vehicles.find((v) => v.id === call.bikeId);
  const eta = etaMin(state, call);
  return (
    <div className="grid gap-5">
      <div>
        <div className="flex items-baseline justify-between gap-2">
          <h2>{call.complaint}</h2>
          <TriageTag triage={call.triage} />
        </div>
        <p>{patientLine(call.patient)}</p>
        <p className="text-muted">{call.place}, {km(call.zoneKm)} from the hospital</p>
      </div>

      {call.status === 'HANDED_OFF' && <p className="note"><strong>Sent to 108/112.</strong> {call.handoffReason}</p>}

      {vehicle && isOpen(call) && (
        <div>
          <p className="text-[24px] font-semibold leading-snug">
            {eta === null ? CALL_STATUS[call.status] : `${mins(eta)} ${call.status === 'TO_HOSPITAL' ? 'to hospital' : 'to patient'}`}
          </p>
          <p className="text-muted">
            {vehicle.callSign}{eta !== null && `, ${CALL_STATUS[call.status].toLowerCase()}`}
            {bike && `. ${bike.callSign} ${call.bikeArrivedAt ? `with the patient since ${clock(call.bikeArrivedAt)}` : 'is going ahead'}`}
          </p>
        </div>
      )}
      <TargetBar call={call} />
      {call.status === 'ON_SCENE' && (
        <button className="btn btn-main btn-big" onClick={() => act({ type: 'leaveScene', callId: call.id })}>Start transport</button>
      )}
      {call.status === 'AT_HOSPITAL' && (
        <button className="btn btn-main btn-big" onClick={() => act({ type: 'confirmHandover', callId: call.id })}>Confirm handover</button>
      )}

      {eta !== null && call.routes && (
        <div>
          <h3 className="mb-2">Route</h3>
          <RouteChoice call={call} />
        </div>
      )}

      <div>
        <h3>Progress</h3>
        <CallTimes times={call.times} />
      </div>

      {call.failovers.length > 0 && (
        <div>
          <h3 className="mb-1">Vehicle changes</h3>
          {call.failovers.map((f) => (
            <p key={f.at}>{clock(f.at)}: {f.from} replaced by {f.to ?? '108/112'}. <span className="text-muted">{f.reason}.</span></p>
          ))}
        </div>
      )}

      {vehicle && isOpen(call) && (
        <div className="border-t border-line pt-4">
          <button className="btn btn-danger" onClick={() => act({ type: 'breakdown', vehicleId: vehicle.id, reason: 'Breakdown simulated from control' })}>
            Simulate breakdown
          </button>
          <p className="mt-1.5 text-[14px] text-muted">Shows how a backup is sent.</p>
        </div>
      )}
    </div>
  );
}

function VehicleList({ focus, onChoose }: { focus: string | null; onChoose: (id: string) => void }) {
  const { state, act } = useSimulation();
  const free = state.vehicles.filter((v) => !blockedReason(state, v)).length;
  return (
    <section className="mb-6">
      <h2 className="mb-1">Vehicles <span className="font-normal text-muted">{free} of {state.vehicles.length} free</span></h2>
      <ul>
        {state.vehicles.map((v) => {
          const why = blockedReason(state, v);
          return (
            <li key={v.id} className="flex items-center gap-2 border-b border-line">
              <button className={`flex min-h-9 min-w-0 flex-1 items-center gap-2 text-left hover:bg-white ${v.id === focus ? 'bg-white' : ''}`} aria-pressed={v.id === focus} onClick={() => onChoose(v.id)}>
                <StatusDot vehicle={v} />
                <span className="whitespace-nowrap font-semibold">{v.callSign}</span>
                <span className="ml-auto truncate text-[14px] text-muted">{v.status === 'BREAKDOWN' ? 'Down' : v.status === 'AVAILABLE' && why ? why : v.status === 'AVAILABLE' && v.trip ? 'Returning to base' : VEHICLE_STATUS[v.status]}</span>
              </button>
              {v.status === 'BREAKDOWN' && <button className="btn btn-small" onClick={() => act({ type: 'repair', vehicleId: v.id })}>Repair</button>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
