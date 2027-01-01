import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { CallTimes, TriageTag } from '../components/call';
import { MapView } from '../components/MapView';
import { describePlace, HOSPITAL, PLACES, placeById } from '../data/places';
import { CALLER_PROFILE } from '../data/seed';
import { aadhaarDigits, etaMin, km, maskAadhaar, TRIAGE_COLOUR } from '../format';
import { LANGS, WORDS, type Lang, type Words } from '../i18n';
import { nearestNode, nodePoint } from '../map/network';
import { zoneKm } from '../sim/dispatch';
import { PHONE } from '../phone/protocol';
import { useSimulation } from '../simulation';
import type { Call, LatLng, Patient, Triage } from '../types';

const SEVERITY: Triage[] = ['RED', 'ORANGE', 'GREEN'];
const BLOOD = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'Not known'];

const LANG = 'pes-dispatch-lang';
function savedLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG);
    return LANGS.find(([l]) => l === saved)?.[0] ?? 'en';
  } catch {
    return 'en';
  }
}

export function Caller() {
  const { state, account } = useSimulation();
  const [again, setAgain] = useState<string | null>(null);
  const latest = state.calls.find((c) => c.callerId === account!.id);
  const [lang, setLang] = useState(savedLang);
  const t = WORDS[lang];
  const choose = (l: Lang) => {
    setLang(l);
    try { localStorage.setItem(LANG, l); } catch { /* the choice just will not be remembered */ }
  };
  const picker = (
    <div className="flex gap-1.5" role="group" aria-label="Language">
      {LANGS.map(([l, name]) => (
        <button key={l} type="button" lang={l} className={`btn btn-small ${l === lang ? 'btn-main' : ''}`} aria-pressed={l === lang} onClick={() => choose(l)}>{name}</button>
      ))}
    </div>
  );
  return (
    <div lang={lang} className="flex flex-1 flex-col lg:min-h-0">
      {latest && latest.id !== again
        ? <Tracking call={latest} t={t} picker={picker} onNew={() => setAgain(latest.id)} />
        : <Request t={t} picker={picker} />}
    </div>
  );
}

const GUEST: Patient = {
  name: '', age: 30, sex: 'Other', phone: '', aadhaar: '', abha: '', bloodGroup: 'Not known',
  allergies: '', insurer: '', policyNo: '', contact: '',
};

function Request({ t, picker }: { t: Words; picker: ReactNode }) {
  const { state, account, act, guided } = useSimulation();
  const [node, setNode] = useState(() => nearestNode(placeById(guided ? 'NEELADRI' : 'VELANKANI')));
  const [triage, setTriage] = useState<Triage | null>(null);
  // Someone on their own phone in the audience: ask for as little as possible.
  const guest = account!.id.startsWith(PHONE);
  const [patient, setPatient] = useState<Patient>(guest ? GUEST : CALLER_PROFILE);
  const [aadhaar, setAadhaar] = useState('');
  const [error, setError] = useState('');
  const pick = (p: LatLng) => setNode(nearestNode(p));
  const away = zoneKm(node);
  const outside = away > state.settings.radiusKm;
  const place = describePlace(nodePoint(node));
  const set = (key: keyof Patient) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setPatient({ ...patient, [key]: e.target.value });

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (!triage) return setError(t.chooseSeverity);
    let masked = patient.aadhaar;
    if (aadhaar) {
      const digits = aadhaarDigits(aadhaar);
      if (!digits) return setError('The Aadhaar number needs 12 digits. You can also leave it blank.');
      masked = maskAadhaar(digits);
    }
    act({
      type: 'createCall',
      input: {
        callerId: account!.id, node, place, triage,
        complaint: String(data.get('complaint')).trim(),
        patient: { ...patient, aadhaar: masked },
        screening: { infant: data.has('infant'), childbirth: data.has('childbirth'), ventilator: data.has('ventilator') },
      },
    });
  };

  return (
    <div className="grid flex-1 lg:min-h-0 lg:grid-cols-[460px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
      <form onSubmit={submit} className="order-2 grid content-start gap-6 px-5 pt-5 lg:order-1 lg:overflow-y-auto">
        <div>
          {picker}
          <h1 className="mt-3">{t.title}</h1>
          <p className="mt-1 text-muted">{t.demo[0]}<a href="tel:112">112</a>{t.demo[1]}<a href="tel:108">108</a>{t.demo[2]}</p>
        </div>

        <div>
          <label htmlFor="place" className="font-semibold">{t.where}</label>
          <p className="text-muted">{t.whereHint}</p>
          <select id="place" className="input mt-1.5" value="" onChange={(e) => pick(placeById(e.target.value))}>
            <option value="" disabled>{place}</option>
            {PLACES.filter((p) => p !== HOSPITAL).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <p className={`mt-1.5 ${outside ? 'note' : 'text-muted'}`}>
            {t.away(km(away))}{outside && ` ${t.outside}`}
          </p>
        </div>

        <div>
          <label htmlFor="complaint" className="font-semibold">{t.what}</label>
          <input id="complaint" name="complaint" className="input mt-1.5" required maxLength={120} placeholder={t.whatHint} />
        </div>

        <fieldset>
          <legend className="mb-1.5 font-semibold">{t.serious}</legend>
          <div className="grid gap-2" role="radiogroup">
            {SEVERITY.map((value) => (
              <button type="button" role="radio" key={value} className="choice border-l-[6px]" style={{ borderLeftColor: TRIAGE_COLOUR[value] }} aria-checked={triage === value} onClick={() => { setTriage(value); setError(''); }}>
                <span className="block font-semibold">{t.severity[value][0]}</span>
                <span className="text-muted">{t.severity[value][1]}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="grid">
          <legend className="mb-1.5 font-semibold">{t.tick}</legend>
          <label className="flex min-h-9 items-center gap-2.5"><input type="checkbox" className="size-5" name="infant" /> {t.infant}</label>
          <label className="flex min-h-9 items-center gap-2.5"><input type="checkbox" className="size-5" name="childbirth" /> {t.labour}</label>
          <label className="flex min-h-9 items-center gap-2.5"><input type="checkbox" className="size-5" name="ventilator" /> {t.ventilator}</label>
        </fieldset>

        {guest ? (
          <div className="grid grid-cols-[1fr_90px] gap-3">
            <label>{t.name}<input className="input mt-1" maxLength={40} value={patient.name} onChange={set('name')} /></label>
            <label>{t.age}<input className="input mt-1" type="number" min={0} max={120} required value={patient.age} onChange={(e) => setPatient({ ...patient, age: Number(e.target.value) })} /></label>
          </div>
        ) : <details className="box px-3 py-2.5">
          <summary><span className="font-semibold">{t.details}</span> <span className="text-muted">{patient.name}, {patient.bloodGroup}</span></summary>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label>{t.name}<input className="input mt-1" required value={patient.name} onChange={set('name')} /></label>
            <label>{t.age}<input className="input mt-1" type="number" min={0} max={120} required value={patient.age} onChange={(e) => setPatient({ ...patient, age: Number(e.target.value) })} /></label>
            <label>Blood group<select className="input mt-1" value={patient.bloodGroup} onChange={set('bloodGroup')}>{BLOOD.map((b) => <option key={b}>{b}</option>)}</select></label>
            <label>Allergies<input className="input mt-1" value={patient.allergies} onChange={set('allergies')} /></label>
            <label>Insurer<input className="input mt-1" value={patient.insurer} onChange={set('insurer')} /></label>
            <label>Policy number<input className="input mt-1" value={patient.policyNo} onChange={set('policyNo')} /></label>
            <label className="col-span-2">
              Aadhaar number <span className="text-muted">(on file: {patient.aadhaar}; only the last 4 digits are kept)</span>
              <input className="input mt-1" inputMode="numeric" autoComplete="off" value={aadhaar} onChange={(e) => { setAadhaar(e.target.value); setError(''); }} placeholder="Leave blank to keep" />
            </label>
          </div>
        </details>}

        {error && <p role="alert" className="note note-red">{error}</p>}
        <div className="sticky bottom-0 -mx-5 border-t border-line bg-white px-5 py-3"><button className="btn btn-main btn-big w-full">{t.submit}</button></div>
      </form>
      <MapView onPick={pick} picked={nodePoint(node)} legend={t.legend} className="order-1 h-[260px] lg:order-2 lg:h-auto" />
    </div>
  );
}

function Tracking({ call, t, picker, onNew }: { call: Call; t: Words; picker: ReactNode; onNew: () => void }) {
  const { state } = useSimulation();
  // The form is longer than this page, so a phone would otherwise open it part-way down.
  useEffect(() => {
    document.getElementById('screen')?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }, []);
  const vehicle = state.vehicles.find((v) => v.id === call.vehicleId);
  const medic = state.paramedics.find((p) => p.id === vehicle?.paramedicId);
  const driver = state.drivers.find((d) => d.id === vehicle?.driverId);
  const eta = etaMin(state, call);
  const done = call.status === 'CLOSED' || call.status === 'HANDED_OFF';
  const wait = t.minutes(eta ?? 0);
  const headline = call.status === 'ASSIGNED' || call.status === 'TO_SCENE' ? t.coming(wait)
    : call.status === 'TO_HOSPITAL' ? t.toHospital(wait)
    : t.status[call.status];

  return (
    <div className="grid flex-1 lg:min-h-0 lg:grid-cols-[460px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
      <div className="order-2 grid content-start gap-5 px-5 py-5 lg:order-1 lg:overflow-y-auto">
        <div>
          {picker}
          <h1 className="mt-4 !text-[28px]">{headline}</h1>
          <p className="mt-1 text-muted">{call.complaint}, {call.place}</p>
        </div>
        {call.status === 'HANDED_OFF' ? (
          <>
            <p className="note">{t.cannot} {t.reason && call.handoffCode ? t.reason[call.handoffCode] : call.handoffReason}</p>
            <div className="flex gap-2">
              <a className="btn btn-main" href="tel:108">{t.call('108')}</a>
              <a className="btn btn-main" href="tel:112">{t.call('112')}</a>
            </div>
            <div>
              <h3>{t.tell}</h3>
              <dl className="facts mt-1">
                <dt>{t.place}</dt><dd>{call.place}</dd>
                <dt>{t.location}</dt><dd>{nodePoint(call.node).lat.toFixed(5)}, {nodePoint(call.node).lng.toFixed(5)}</dd>
                <dt>{t.priority}</dt><dd>{t.reason ? t.severity[call.triage][0] : <TriageTag triage={call.triage} />}</dd>
              </dl>
            </div>
          </>
        ) : (
          <>
            {vehicle && !done && (
              <dl className="facts">
                <dt>{t.ambulance}</dt><dd><strong>{vehicle.plate}</strong> ({vehicle.callSign})</dd>
                <dt>{t.driver}</dt><dd>{driver?.name}, <a href={`tel:${driver?.phone.replace(/\s/g, '')}`}>{driver?.phone}</a></dd>
                <dt>{t.paramedic}</dt><dd>{medic?.name}</dd>
              </dl>
            )}
            {call.bikeId && <p>{call.bikeArrivedAt ? t.bikeHere : t.bikeComing}</p>}
            {call.failovers.length > 0 && !done && <p className="note">{t.replaced}</p>}
            <p className="text-muted">{t.expecting}</p>
            <div><h3>{t.progress}</h3><CallTimes times={call.times} names={t.steps} /></div>
          </>
        )}
        {done && <div><button className="btn" onClick={onNew}>{t.again}</button></div>}
      </div>
      <MapView call={call} legend={t.legend} className="order-1 h-[320px] lg:order-2 lg:h-auto" />
    </div>
  );
}
