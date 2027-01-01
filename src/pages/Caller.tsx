import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { CallTimes, TriageTag } from '../components/call';
import { MapView } from '../components/MapView';
import { describePlace, HOSPITAL, PLACES, placeById } from '../data/places';
import { CALLER_PROFILE } from '../data/seed';
import { aadhaarDigits, against, arrival, etaMin, km, maskAadhaar, TRIAGE_COLOUR } from '../format';
import { LANGS, WORDS, type Lang, type Words } from '../i18n';
import { nearestNode, nodePoint } from '../map/network';
import { zoneKm } from '../sim/dispatch';
import { PHONE } from '../phone/protocol';
import { useSimulation } from '../simulation';
import { isOpen, type CallInput } from '../sim/state';
import type { Call, HandoffCode, LatLng, Patient, Screening, Triage } from '../types';

const SEVERITY: Triage[] = ['RED', 'ORANGE', 'GREEN'];
const NEED_TEXT = { infant: 'infant', childbirth: 'labour', ventilator: 'ventilator' } as const;
const SPECIAL = ['infant', 'childbirth', 'ventilator'] as const;
/** 102 is the mother and newborn service. */
const numbers = (code?: HandoffCode): [string, string] => (code === 'infant' || code === 'childbirth' ? ['108', '102'] : ['108', '112']);

/** What was last sent, so a mistake can be corrected without typing it all again. */
type Draft = Pick<CallInput, 'node' | 'triage' | 'complaint' | 'patient' | 'screening'>;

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
  const [draft, setDraft] = useState<Draft | null>(null);
  const [restore, setRestore] = useState(false);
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
        ? <Tracking call={latest} t={t} picker={picker} onNew={() => { setRestore(false); setAgain(latest.id); }}
            onChange={draft && (() => { setRestore(true); setAgain(latest.id); })} />
        : <Request t={t} picker={picker} draft={restore ? draft : null} onSend={setDraft}
            onBack={latest && isOpen(latest) ? () => setAgain(null) : null} />}
    </div>
  );
}

const GUEST: Patient = {
  name: '', age: 30, sex: 'Other', phone: '', aadhaar: '', abha: '', bloodGroup: 'Not known',
  allergies: '', insurer: '', policyNo: '', contact: '',
};

function Request({ t, picker, draft, onSend, onBack }: {
  t: Words; picker: ReactNode; draft: Draft | null; onSend: (d: Draft) => void; onBack: (() => void) | null;
}) {
  const { state, account, act, guided } = useSimulation();
  const [node, setNode] = useState(() => draft?.node ?? nearestNode(placeById(guided ? 'NEELADRI' : 'VELANKANI')));
  const [triage, setTriage] = useState<Triage | null>(draft?.triage ?? null);
  const [needs, setNeeds] = useState<Screening>(draft?.screening ?? { infant: false, childbirth: false, ventilator: false });
  // Someone on their own phone in the audience: ask for as little as possible.
  const guest = account!.id.startsWith(PHONE);
  const [patient, setPatient] = useState<Patient>(draft?.patient ?? (guest ? GUEST : CALLER_PROFILE));
  const [aadhaar, setAadhaar] = useState('');
  const [error, setError] = useState<'severity' | 'aadhaar' | null>(null);
  const pick = (p: LatLng) => setNode(nearestNode(p));
  const away = zoneKm(node);
  const outside = away > state.settings.radiusKm;
  const place = describePlace(nodePoint(node));
  const special = SPECIAL.find((k) => needs[k]);
  const set = (key: keyof Patient) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setPatient({ ...patient, [key]: e.target.value });

  const setAge = (e: React.ChangeEvent<HTMLInputElement>) => setPatient({ ...patient, age: Math.min(120, Math.max(0, Number(e.target.value))) });
  /** Takes the caller to the question that is stopping the request. */
  const fail = (at: 'severity' | 'aadhaar') => {
    setError(at);
    const field = document.getElementById(at)!;
    field.closest('details')?.setAttribute('open', '');
    field.scrollIntoView({ block: 'center' });
    (field.querySelector('button') ?? field).focus({ preventScroll: true });
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (!triage) return fail('severity');
    let masked = patient.aadhaar;
    if (aadhaar) {
      const digits = aadhaarDigits(aadhaar);
      if (!digits) return fail('aadhaar');
      masked = maskAadhaar(digits);
    }
    const request: Draft = { node, triage, complaint: String(data.get('complaint')).trim(), patient: { ...patient, name: patient.name.trim() || (guest ? '' : 'Name not given'), aadhaar: masked }, screening: needs };
    onSend(request);
    act({
      type: 'createCall',
      // A baby's age is 0, whatever the saved profile says.
      input: { ...request, callerId: account!.id, place, patient: needs.infant ? { ...request.patient, age: 0 } : request.patient },
    });
  };

  return (
    <div className="grid flex-1 lg:min-h-0 lg:grid-cols-[460px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
      <form onSubmit={submit} className="order-2 grid content-start gap-6 px-5 pt-5 lg:order-1 lg:overflow-y-auto">
        <div>
          {picker}
          {onBack && <button type="button" className="btn mt-3" onClick={onBack}>{t.back}</button>}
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
            {t.away(km(away))}{outside && <> {t.reason.outside} {t.callYourself(...numbers('outside'))}</>}
          </p>
        </div>

        <div>
          <label htmlFor="complaint" className="font-semibold">{t.what}</label>
          <input id="complaint" name="complaint" className="input mt-1.5" defaultValue={draft?.complaint} required maxLength={120} placeholder={t.whatHint} />
        </div>

        <fieldset id="severity">
          <legend className="mb-1.5 font-semibold">{t.serious}</legend>
          {error === 'severity' && <p role="alert" className="note note-red mb-2">{t.chooseSeverity}</p>}
          <div className="grid gap-2" role="radiogroup">
            {SEVERITY.map((value) => (
              <button type="button" role="radio" key={value} className="choice border-l-[6px]" style={{ borderLeftColor: TRIAGE_COLOUR[value] }} aria-checked={triage === value} onClick={() => { setTriage(value); setError(null); }}>
                <span className="block font-semibold">{t.severity[value][0]}</span>
                <span className="text-muted">{t.severity[value][1]}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="grid">
          <legend className="mb-1.5 font-semibold">{t.tick}</legend>
          {SPECIAL.map((k) => (
            <label key={k} className="flex min-h-9 items-center gap-2.5">
              <input type="checkbox" className="size-5" checked={needs[k]} onChange={(e) => setNeeds({ ...needs, [k]: e.target.checked })} /> {t[NEED_TEXT[k]]}
            </label>
          ))}
          <div aria-live="polite">
            {special && (
              <div className="note mt-2">
                <p><strong>{t.reason[special]}</strong> {t.callYourself(...numbers(special))}</p>
                <CallButtons t={t} code={special} small />
              </div>
            )}
          </div>
        </fieldset>

        {guest ? (
          <div className="grid grid-cols-[1fr_90px] gap-3">
            <label>{t.name}<input className="input mt-1" maxLength={40} value={patient.name} onChange={set('name')} /></label>
            <label>{t.age}<input className="input mt-1" type="number" min={0} max={120} required value={patient.age} onChange={setAge} /></label>
          </div>
        ) : <details className="box px-3 py-2.5">
          <summary><span className="font-semibold">{t.details}</span> <span className="text-muted">{patient.name}, {patient.bloodGroup}</span></summary>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label>{t.name}<input className="input mt-1" value={patient.name} onChange={set('name')} /></label>
            <label>{t.age}<input className="input mt-1" type="number" min={0} max={120} required value={patient.age} onChange={setAge} /></label>
            <label>Blood group<select className="input mt-1" value={patient.bloodGroup} onChange={set('bloodGroup')}>{BLOOD.map((b) => <option key={b}>{b}</option>)}</select></label>
            <label>Allergies<input className="input mt-1" value={patient.allergies} onChange={set('allergies')} /></label>
            <label>Insurer<input className="input mt-1" value={patient.insurer} onChange={set('insurer')} /></label>
            <label>Policy number<input className="input mt-1" value={patient.policyNo} onChange={set('policyNo')} /></label>
            <label className="col-span-2">
              Aadhaar number <span className="text-muted">(on file: {patient.aadhaar}; only the last 4 digits are kept)</span>
              <input id="aadhaar" className="input mt-1" inputMode="numeric" autoComplete="off" value={aadhaar} onChange={(e) => { setAadhaar(e.target.value); setError(null); }} placeholder="Leave blank to keep" />
              {error === 'aadhaar' && <span role="alert" className="note note-red mt-1.5 block">The Aadhaar number needs 12 digits. You can also leave it blank.</span>}
            </label>
          </div>
        </details>}

        <div className="sticky bottom-0 -mx-5 border-t border-line bg-white px-5 py-3"><button className="btn btn-main btn-big w-full">{t.submit}</button></div>
      </form>
      <MapView onPick={pick} picked={nodePoint(node)} legend={t.legend} className="order-1 h-[260px] lg:order-2 lg:h-auto" />
    </div>
  );
}

function CallButtons({ t, code, small }: { t: Words; code?: HandoffCode; small?: boolean }) {
  return (
    <div className="mt-3 flex gap-2">
      {numbers(code).map((n) => <a key={n} className={`btn btn-main ${small ? '' : 'btn-big flex-1'}`} href={`tel:${n}`}>{t.call(n)}</a>)}
    </div>
  );
}

function Tracking({ call, t, picker, onNew, onChange }: {
  call: Call; t: Words; picker: ReactNode; onNew: () => void; onChange: (() => void) | null;
}) {
  const english = t === WORDS.en;
  const need = SPECIAL.find((k) => k === call.handoffCode);
  const { state, account } = useSimulation();
  const reach = arrival(state, call);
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
    : call.status === 'HANDED_OFF' ? t.callNow(...numbers(call.handoffCode))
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
            {/* English gives the dispatcher's own figures when distance or time is the reason. */}
            <p className="note">
              <strong>{t.cannot}</strong> {call.handoffCode && (!english || need) ? t.reason[call.handoffCode] : call.handoffReason} {t.callYourself(...numbers(call.handoffCode))}
            </p>
            <CallButtons t={t} code={call.handoffCode} />
            <div>
              <h3>{t.tell}</h3>
              <dl className="facts mt-1">
                <dt>{t.what}</dt><dd className="font-semibold">{call.complaint}</dd>
                {need && <><dt /><dd className="font-semibold">{t[NEED_TEXT[need]]}</dd></>}
                <dt>{t.place}</dt><dd>{call.place}</dd>
                <dt>{t.location}</dt><dd>{nodePoint(call.node).lat.toFixed(5)}, {nodePoint(call.node).lng.toFixed(5)}</dd>
                <dt>{t.priority}</dt><dd>{!english ? t.severity[call.triage][0] : <TriageTag triage={call.triage} />}</dd>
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
            {reach && !reach.done && against(reach).late && (
              <div className="note"><p>{t.late('108', '112')}</p><CallButtons t={t} small /></div>
            )}
            {call.bikeId && <p>{call.bikeArrivedAt ? t.bikeHere : t.bikeComing}</p>}
            {call.failovers.length > 0 && !done && <p className="note">{t.replaced}</p>}
            <p className="text-muted">{t.expecting}</p>
            <div><h3>{t.progress}</h3><CallTimes times={call.times} names={t.steps} /></div>
          </>
        )}
        {/* The host takes one open request per phone. */}
        {(done || !account!.id.startsWith(PHONE)) && (
          <div className="flex flex-wrap gap-2">
            {call.status === 'HANDED_OFF' && onChange && <button className="btn" onClick={onChange}>{t.change}</button>}
            <button className="btn" onClick={onNew}>{t.again}</button>
          </div>
        )}
      </div>
      <MapView call={call} own legend={t.legend} className="order-1 h-[320px] lg:order-2 lg:h-auto" />
    </div>
  );
}
