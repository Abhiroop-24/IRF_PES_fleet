import { useState } from 'react';
import { RouteChoice, TargetBar, TriageTag } from '../components/call';
import { MapView } from '../components/MapView';
import { etaMin, mins, patientLine, vehicleStatus } from '../format';
import { useSimulation } from '../simulation';

export function Driver() {
  const { state, account, act } = useSimulation();
  const vehicle = state.vehicles.find((v) => v.id === account!.vehicleId)!;
  const call = state.calls.find((c) => c.id === vehicle.callId) ?? null;
  const eta = call && etaMin(state, call);
  const toHospital = call?.status === 'TO_HOSPITAL' || call?.status === 'AT_HOSPITAL';

  return (
    <div className="grid flex-1 lg:min-h-0 lg:grid-cols-[420px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
      <div className="order-2 grid content-start gap-5 px-5 py-5 lg:order-1 lg:overflow-y-auto">
        {vehicle.status === 'BREAKDOWN' && (
          <>
            <h1>Vehicle out of service</h1>
            <p>Your call has been passed on. Control can see where you are.</p>
            <button className="btn btn-main btn-big" onClick={() => act({ type: 'repair', vehicleId: vehicle.id })}>Vehicle repaired</button>
          </>
        )}

        {vehicle.status !== 'BREAKDOWN' && !call && (
          <div>
            <h1>{vehicle.status === 'AVAILABLE' ? 'No call' : vehicleStatus(vehicle)}</h1>
            {vehicle.status === 'AVAILABLE' && <p className="mt-1 text-muted">{vehicle.trip ? 'Return to your waiting place.' : 'Stay at your waiting place.'}</p>}
          </div>
        )}

        {call && (
          <>
            <div>
              {vehicle.status === 'ON_SCENE' ? <p className="text-[24px] font-semibold leading-snug">Wait for the paramedic to start transport</p>
                : vehicle.status === 'AT_HOSPITAL' ? <p className="text-[24px] font-semibold leading-snug">Wait for the emergency department</p>
                : (
                  <p className="leading-none">
                    <span className="text-[44px] font-bold">{mins(eta ?? 0)}</span>
                    <span className="ml-2 text-[20px] font-semibold">{vehicle.status === 'ASSIGNED' ? 'away. Leave now.' : 'away'}</span>
                  </p>
                )}
              <h1 className="mt-3">{toHospital ? 'PES Hospital, emergency entrance' : call.place}</h1>
              <p className="mt-2 flex items-baseline gap-2"><TriageTag triage={call.triage} /> <span>{call.complaint}. {patientLine(call.patient)}.</span></p>
            </div>
            {!call.times.t3 && <TargetBar call={call} />}
            {vehicle.trip && <div><h2 className="mb-2">Route</h2><RouteChoice call={call} /></div>}
            <Breakdown key={call.id} onConfirm={() => act({ type: 'breakdown', vehicleId: vehicle.id, reason: 'Driver reported a breakdown' })} />
          </>
        )}
        <p className="text-[14px] text-muted">{vehicle.callSign}, {vehicle.plate}. Arrival times are recorded from GPS, so there is nothing to tap when you arrive.</p>
      </div>
      <MapView call={call} own chase focus={vehicle.id} className="order-1 h-[40dvh] lg:order-2 lg:h-auto" />
    </div>
  );
}

/** Asks twice: a slip here would send the call to another ambulance. */
function Breakdown({ onConfirm }: { onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button className="btn btn-danger btn-big" onClick={() => setAsking(true)}>Report breakdown</button>;
  return (
    <div className="note note-red" role="alertdialog" aria-label="Report breakdown">
      <p><strong>Is the vehicle unable to continue?</strong> Another ambulance will take this call.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button autoFocus className="btn" onClick={() => setAsking(false)}>No, keep going</button>
        <button className="btn btn-danger" onClick={onConfirm}>Yes, send another</button>
      </div>
    </div>
  );
}
