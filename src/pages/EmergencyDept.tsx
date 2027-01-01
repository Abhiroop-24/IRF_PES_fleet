import { useState } from 'react';
import { CallTimes, PatientFacts, TriageTag, VitalsPanel } from '../components/call';
import { clock, duration, etaMin, mins, patientLine } from '../format';
import { isOpen } from '../sim/state';
import { useSimulation } from '../simulation';
import type { Call, Readiness } from '../types';

const ORDER = { RED: 0, ORANGE: 1, GREEN: 2 };

export function EmergencyDept() {
  const { state } = useSimulation();
  const incoming = state.calls.filter(isOpen).sort((a, b) => ORDER[a.triage] - ORDER[b.triage] || a.times.t0 - b.times.t0);
  const done = state.calls.filter((c) => c.status === 'CLOSED');
  return (
    <div className="mx-auto w-full max-w-[1280px] px-5 py-5">
      <h1>{incoming.length ? `${incoming.length} ${incoming.length === 1 ? 'patient' : 'patients'} on the way` : 'No patients on the way'}</h1>
      {!incoming.length && <p className="mt-1 text-muted">Patients are listed here as soon as an ambulance is assigned.</p>}
      {incoming.map((c, i) => <Arrival key={c.id} call={c} first={i === 0} />)}

      {done.length > 0 && (
        <section className="mt-10">
          <h2>Handed over</h2>
          <table className="table">
            <thead><tr><th>Call</th><th>Patient</th><th>Arrived</th><th className="num">Response (T0–T3)</th><th className="num">Handover (T4–T5)</th></tr></thead>
            <tbody>
              {done.map((c) => (
                <tr key={c.id}>
                  <td>{c.id}</td><td>{patientLine(c.patient)}</td><td>{clock(c.times.t4!)}</td>
                  <td className="num">{duration(c.times.t3! - c.times.t0)}</td><td className="num">{duration(c.times.t5! - c.times.t4!)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

function Arrival({ call, first }: { call: Call; first: boolean }) {
  const [open, setOpen] = useState(first);
  const { state, act } = useSimulation();
  const vehicle = state.vehicles.find((v) => v.id === call.vehicleId);
  const eta = etaMin(state, call);
  const checks: [keyof Readiness, string][] = [
    ['bed', 'Bed reserved'],
    ['team', 'Team ready'],
    ['blood', `${call.patient.bloodGroup} blood ready`],
    ['specialist', 'Specialist paged'],
  ];
  const ready = checks.filter(([key]) => call.readiness[key]).length;
  const [big, small] = call.status === 'AT_HOSPITAL' ? ['At the door', 'Waiting for handover']
    : call.status === 'TO_HOSPITAL' ? [mins(eta ?? 0), 'until they arrive']
    : call.status === 'ON_SCENE' ? ['On scene', 'Crew is with the patient']
    : [mins(eta ?? 0), 'until the crew reaches the patient'];

  return (
    <article className={`box mt-4 border-l-[6px] ${call.status === 'AT_HOSPITAL' ? '!border-l-orange' : '!border-l-navy'}`}>
      <div className="grid items-center gap-x-6 gap-y-3 px-5 py-4 md:grid-cols-[210px_minmax(0,1fr)_auto]">
        <div>
          <p className="text-[28px] font-bold leading-tight">{big}</p>
          <p className="text-[14px] text-muted">{small}</p>
        </div>
        <div>
          <h2 className="flex flex-wrap items-center gap-x-3">{patientLine(call.patient)} <TriageTag triage={call.triage} /></h2>
          <p>{call.complaint}</p>
          <p className="text-[14px] text-muted">{call.id}, {vehicle?.callSign}. Alerted {call.alertedAt ? clock(call.alertedAt) : '–'}. {ready} of 4 ready.</p>
        </div>
        <div className="flex gap-2">
          <button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide details' : 'Show details'}</button>
          {call.status === 'AT_HOSPITAL' && <button className="btn btn-main" onClick={() => act({ type: 'confirmHandover', callId: call.id })}>Confirm handover</button>}
        </div>
      </div>
      {open && (
        <div className="grid gap-x-10 gap-y-7 border-t border-line px-5 py-5 md:grid-cols-2 xl:grid-cols-[1fr_1.4fr_1fr]">
          <div>
            <h3 className="mb-2">Prepare</h3>
            <div className="mb-5 grid grid-cols-2 gap-2">
              {checks.map(([key, label]) => (
                <label key={key} className={`flex min-h-11 items-center gap-2 rounded border px-3 py-1.5 ${call.readiness[key] ? 'border-green bg-[#edf6f0]' : 'border-[#aab3bf]'}`}>
                  <input type="checkbox" className="size-4 shrink-0 accent-[#1c6b43]" checked={call.readiness[key]} onChange={(e) => act({ type: 'setReadiness', callId: call.id, patch: { [key]: e.target.checked } })} /> {label}
                </label>
              ))}
            </div>
            <PatientFacts patient={call.patient} />
          </div>
          <div><h3 className="mb-2">Vitals</h3><VitalsPanel vitals={call.vitals} /></div>
          <div><h3>Progress</h3><CallTimes times={call.times} /></div>
        </div>
      )}
    </article>
  );
}
