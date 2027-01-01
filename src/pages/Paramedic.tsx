import { CallTimes, PatientFacts, TriageTag, VitalsPanel } from '../components/call';
import { etaMin, mins, patientLine, TRIAGE_LABEL } from '../format';
import { useSimulation } from '../simulation';
import type { Triage } from '../types';

export function Paramedic() {
  const { state, account, act } = useSimulation();
  const me = state.paramedics.find((p) => p.id === account!.paramedicId)!;
  const vehicle = state.vehicles.find((v) => v.paramedicId === me.id);
  const call = state.calls.find((c) => c.id === vehicle?.callId);
  const eta = call ? etaMin(state, call) : null;

  if (!call) {
    return (
      <div className="mx-auto w-full max-w-[640px] px-5 py-12">
        <h1>{me.onDuty ? 'On duty, no call' : 'Off duty'}</h1>
        <p className="mt-2 text-muted">
          {me.onDuty ? 'The patient’s details appear here as soon as your vehicle is assigned.' : vehicle ? `${vehicle.callSign} cannot be sent until you sign on.` : 'You have no vehicle.'}
        </p>
        <button className={`btn btn-big mt-5 ${me.onDuty ? '' : 'btn-main'}`} onClick={() => act({ type: 'toggleDuty', paramedicId: me.id })}>{me.onDuty ? 'Sign off duty' : 'Sign on duty'}</button>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1200px] px-5 py-5">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 border-b border-line pb-5">
        <div>
          <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1">{patientLine(call.patient)} <TriageTag triage={call.triage} /></h1>
          <p className="mt-1 text-[17px]">{call.complaint}</p>
          <p className="text-muted">{call.place}, {vehicle!.callSign}</p>
        </div>
        {call.status === 'ON_SCENE' ? (
          <button className="btn btn-main btn-big w-full sm:w-auto" onClick={() => act({ type: 'leaveScene', callId: call.id })}>Patient on board, go to hospital</button>
        ) : (
          <p className="text-[24px] font-semibold">
            {call.status === 'AT_HOSPITAL' ? 'Waiting for the hospital to take over' : `${mins(eta ?? 0)} to ${call.status === 'TO_HOSPITAL' ? 'hospital' : 'patient'}`}
          </p>
        )}
      </div>

      <div className="grid gap-x-12 gap-y-8 py-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section>
          <h2 className="mb-3">Vitals</h2>
          <VitalsPanel vitals={call.vitals} />
          {call.vitals.length > 0 && <p className="mt-1 text-[14px] text-muted">The emergency department sees the same readings.</p>}
          <h2 className="mb-2 mt-8">Priority</h2>
          <div className="grid max-w-[460px] grid-cols-3 gap-2">
            {(Object.keys(TRIAGE_LABEL) as Triage[]).map((t) => (
              <button key={t} className="choice text-center" aria-pressed={call.triage === t} onClick={() => act({ type: 'setTriage', callId: call.id, triage: t })}>{TRIAGE_LABEL[t]}</button>
            ))}
          </div>
        </section>
        <div className="grid content-start gap-8">
          <PatientFacts patient={call.patient} />
          <section><h2>Progress</h2><CallTimes times={call.times} /></section>
        </div>
      </div>
    </div>
  );
}
