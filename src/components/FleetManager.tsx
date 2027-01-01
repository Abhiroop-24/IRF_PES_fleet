import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { PLACES } from '../data/places';
import { aadhaarDigits, maskAadhaar, uptime, vehicleStatus } from '../format';
import { useSimulation } from '../simulation';
import { StatusDot } from './StatusDot';
import type { Certification, VehicleType } from '../types';

type Form = 'vehicle' | 'driver' | 'paramedic';

/** Vehicles and crew. With `partner` set it shows and registers only that operator's fleet. */
export function FleetManager({ partner }: { partner?: string }) {
  const { state, act } = useSimulation();
  const [form, setForm] = useState<Form | null>(null);
  const mine = <T extends { partner?: string }>(list: T[]) => (partner ? list.filter((x) => x.partner === partner) : list);
  const name = (list: { id: string; name: string }[], id: string | null) => list.find((x) => x.id === id)?.name ?? '–';

  return (
    <div className="grid gap-8">
      {form && (
        <Dialog onClose={() => setForm(null)}>
          {form === 'vehicle' ? <VehicleForm partner={partner} onDone={() => setForm(null)} /> : <CrewForm kind={form} partner={partner} onDone={() => setForm(null)} />}
        </Dialog>
      )}

      <section className="overflow-x-auto">
        <div className="flex items-center justify-between"><h2>Vehicles</h2><button className="btn" onClick={() => setForm('vehicle')}>Register vehicle</button></div>
        <table className="table">
          <thead>
            <tr>
              <th>Call sign</th><th>Plate</th><th>Type</th>{!partner && <th>Operator</th>}<th>Driver</th><th>Paramedic</th>
              <th>Status</th><th className="num">Uptime</th><th className="num">Service due</th><th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {mine(state.vehicles).map((v) => (
              <tr key={v.id}>
                <td className="whitespace-nowrap font-semibold">{v.callSign}</td>
                <td className="whitespace-nowrap">{v.plate}</td>
                <td>{v.type === 'BIKE' ? 'Bike' : v.type}{v.reserve && ', reserve'}</td>
                {!partner && <td>{v.partner ?? 'PES'}</td>}
                <td>{name(state.drivers, v.driverId)}</td>
                <td>{name(state.paramedics, v.paramedicId)}</td>
                <td>
                  <span className="inline-flex items-center gap-2"><StatusDot vehicle={v} />{vehicleStatus(v)}</span>
                  {!v.gpsOn && <span className="text-red">, no GPS</span>}
                </td>
                <td className="num">{uptime(state, v).toFixed(0)}%</td>
                <td className="num whitespace-nowrap">{Math.round(v.serviceDueKm).toLocaleString('en-IN')} km</td>
                <td className="!py-1.5 !pr-0">
                  <div className="flex justify-end gap-2 whitespace-nowrap">
                    <button className="btn btn-small" onClick={() => act({ type: 'toggleGps', vehicleId: v.id })}>{v.gpsOn ? 'Cut GPS' : 'Restore GPS'}</button>
                    {v.status === 'BREAKDOWN' ? (
                      <button className="btn btn-small" onClick={() => act({ type: 'repair', vehicleId: v.id })}>Mark repaired</button>
                    ) : (
                      <button className="btn btn-small" disabled={!!v.callId} onClick={() => act({ type: 'toggleMaintenance', vehicleId: v.id })}>
                        {v.status === 'MAINTENANCE' ? 'Mark serviced' : 'Take in for service'}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="grid gap-8 xl:grid-cols-2">
        <section className="overflow-x-auto">
          <div className="flex items-center justify-between"><h2>Paramedics</h2><button className="btn" onClick={() => setForm('paramedic')}>Register paramedic</button></div>
          <table className="table">
            <thead><tr><th>Name</th><th>Certificate</th><th>Aadhaar</th><th>Duty</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {mine(state.paramedics).map((p) => (
                <tr key={p.id}>
                  <td className="font-semibold">{p.name}</td>
                  <td>{p.certification}{p.ridesBike && ', rides bike'}</td>
                  <td className="whitespace-nowrap">{p.aadhaar}</td>
                  <td>{p.onDuty ? 'On duty' : <span className="text-red">Off duty</span>}</td>
                  <td className="!py-1.5 !pr-0 text-right">
                    <button className="btn btn-small whitespace-nowrap" onClick={() => act({ type: 'toggleDuty', paramedicId: p.id })}>{p.onDuty ? 'Sign off' : 'Sign on'}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="overflow-x-auto">
          <div className="flex items-center justify-between"><h2>Drivers</h2><button className="btn" onClick={() => setForm('driver')}>Register driver</button></div>
          <table className="table">
            <thead><tr><th>Name</th><th>Licence</th><th>Aadhaar</th><th>Pay</th></tr></thead>
            <tbody>
              {mine(state.drivers).map((d) => (
                <tr key={d.id}>
                  <td className="font-semibold">{d.name}</td>
                  <td>{d.licence}</td>
                  <td className="whitespace-nowrap">{d.aadhaar}</td>
                  <td>{d.payDue ? <span className="text-red">Overdue</span> : 'Up to date'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}

/** Native modal: Escape closes it and focus stays inside. */
function Dialog({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} className="m-auto w-[min(680px,94vw)] rounded border border-line p-6 text-ink">
      {children}
    </dialog>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block">{label}</span>
      {children}
      {error && <span className="mt-1 block text-red">{error}</span>}
    </label>
  );
}

const text = (data: FormData, key: string) => String(data.get(key) ?? '').trim();

function VehicleForm({ partner, onDone }: { partner?: string; onDone: () => void }) {
  const { state, act } = useSimulation();
  const [error, setError] = useState('');
  const spare = <T extends { id: string; partner?: string }>(list: T[], key: 'driverId' | 'paramedicId') =>
    list.filter((x) => x.partner === partner && !state.vehicles.some((v) => v[key] === x.id));
  const drivers = spare(state.drivers, 'driverId');
  const medics = spare(state.paramedics, 'paramedicId');

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const callSign = text(data, 'callSign').toUpperCase();
    if (state.vehicles.some((v) => v.callSign === callSign)) return setError(`${callSign} is already registered.`);
    act({
      type: 'addVehicle',
      input: {
        callSign,
        plate: text(data, 'plate').toUpperCase(),
        type: text(data, 'type') as VehicleType,
        ownership: partner ? 'PARTNER' : 'PES',
        partner,
        home: text(data, 'home'),
        driverId: text(data, 'driver') || null,
        paramedicId: text(data, 'paramedic') || null,
      },
    });
    onDone();
  };
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <h2 className="sm:col-span-2">Register vehicle</h2>
      <Field label="Call sign" error={error}><input name="callSign" className="input" required onChange={() => setError('')} /></Field>
      <Field label="Number plate"><input name="plate" className="input" required /></Field>
      <Field label="Type">
        <select name="type" className="input">
          <option value="ALS">Advanced life support (ALS)</option>
          <option value="BLS">Basic life support (BLS)</option>
          <option value="BIKE">Bike responder</option>
        </select>
      </Field>
      <Field label="Staging point">
        <select name="home" className="input">{PLACES.filter((p) => p.staging).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </Field>
      <Field label="Driver">
        <select name="driver" className="input"><option value="">None yet</option>{drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
      </Field>
      <Field label="Paramedic">
        <select name="paramedic" className="input"><option value="">None yet</option>{medics.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </Field>
      <p className="text-muted sm:col-span-2">
        Only crew without a vehicle are listed. A vehicle needs both before it can be sent. Beyond {state.settings.maxPrimary} primary
        ambulances, new ones join as reserves.
      </p>
      <Buttons onCancel={onDone} />
    </form>
  );
}

function CrewForm({ kind, partner, onDone }: { kind: 'driver' | 'paramedic'; partner?: string; onDone: () => void }) {
  const { act } = useSimulation();
  const [error, setError] = useState('');
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const digits = aadhaarDigits(text(data, 'aadhaar'));
    if (!digits) return setError('Enter all 12 digits.');
    const common = {
      name: text(data, 'name'), phone: text(data, 'phone'), aadhaar: maskAadhaar(digits),
      ownership: partner ? ('PARTNER' as const) : ('PES' as const), partner,
    };
    if (kind === 'driver') act({ type: 'addDriver', input: { ...common, licence: text(data, 'licence').toUpperCase() } });
    else act({ type: 'addParamedic', input: { ...common, certification: text(data, 'certification') as Certification, ridesBike: data.has('bike') } });
    onDone();
  };
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <h2 className="sm:col-span-2">Register {kind}</h2>
      <Field label="Full name"><input name="name" className="input" required /></Field>
      <Field label="Phone"><input name="phone" type="tel" className="input" required /></Field>
      {kind === 'driver' ? (
        <Field label="Licence number"><input name="licence" className="input" required /></Field>
      ) : (
        <Field label="Certificate">
          <select name="certification" className="input">{['EMT-P', 'EMT-B', 'BSc EMS', 'Trauma'].map((c) => <option key={c}>{c}</option>)}</select>
        </Field>
      )}
      <Field label="Aadhaar number (only the last 4 digits are kept)" error={error}>
        <input name="aadhaar" className="input" inputMode="numeric" autoComplete="off" required onChange={() => setError('')} />
      </Field>
      {kind === 'paramedic' && <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" name="bike" /> Can ride the responder bike</label>}
      <Buttons onCancel={onDone} />
    </form>
  );
}

const Buttons = ({ onCancel }: { onCancel: () => void }) => (
  <div className="flex gap-2 sm:col-span-2">
    <button className="btn btn-main">Register</button>
    <button type="button" className="btn" onClick={onCancel}>Cancel</button>
  </div>
);
