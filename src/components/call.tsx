import { useState } from 'react';
import { against, arrival, clock, duration, km, mins, TRIAGE_COLOUR, TRIAGE_LABEL } from '../format';
import { overlap } from '../map/network';
import { WORDS } from '../i18n';
import { useSimulation } from '../simulation';
import type { Call, Patient, Plan, Times, Triage, Vitals } from '../types';


export function TriageTag({ triage }: { triage: Triage }) {
  return (
    <span className="inline-block whitespace-nowrap rounded-sm px-1.5 text-[14px] font-semibold text-white" style={{ background: TRIAGE_COLOUR[triage] }}>
      {TRIAGE_LABEL[triage]}
    </span>
  );
}

const STEPS: (keyof Times)[] = ['t0', 't1', 't2', 't3', 't4', 't5'];

/** T0 to T5 as a timeline, with the time each step took. Pass `names` for callers, who do not need the codes. */
export function CallTimes({ times, names }: { times: Times; names?: Record<keyof Times, string> }) {
  const reached = STEPS.findLastIndex((key) => times[key]);
  return (
    <ol className="mt-2">
      {STEPS.map((key, i) => {
        const at = times[key];
        const prev = i ? times[STEPS[i - 1]] : undefined;
        return (
          <li key={key} className={`relative flex items-baseline gap-3 pb-3 pl-6 last:pb-0 ${at ? '' : 'text-muted'}`} aria-current={i === reached ? 'step' : undefined}>
            {i < STEPS.length - 1 && <span className={`absolute left-[5px] top-3 h-full w-0.5 ${i < reached ? 'bg-navy' : 'bg-line'}`} />}
            <span className={`absolute left-0 top-[5px] size-3 rounded-full border-2 ${at ? 'border-navy bg-navy' : 'border-[#aab3bf] bg-white'}`} />
            <span className={`min-w-0 flex-1 ${i === reached ? 'font-semibold' : ''}`}>{names?.[key] ?? <>{WORDS.en.steps[key]} <span className="text-[13px] font-normal text-muted">{key.toUpperCase()}</span></>}</span>
            {at && prev ? <span className="whitespace-nowrap text-[14px] text-muted">+{duration(at - prev)}</span> : null}
            <span className="w-[4.6em] text-right">{at ? clock(at) : ''}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Whether the ambulance reaches the patient within the target for this priority. */
export function TargetBar({ call }: { call: Call }) {
  const { state } = useSimulation();
  const a = arrival(state, call);
  if (!a) return null;
  const { text, late } = against(a);
  const gone = a.done ? a.min : Math.min(a.min, (state.now - call.times.t0) / 60_000);
  const scale = Math.max(a.min, a.target) * 1.08;
  const at = (min: number) => `${(100 * min) / scale}%`;
  const colour = late ? 'var(--color-red)' : 'var(--color-green)';
  return (
    <div>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span>{a.done ? 'Response time' : 'Expected response'} <strong>{mins(a.min)}</strong></span>
        <strong style={{ color: colour }}>{late ? '▲ ' : ''}{text}</strong>
      </p>
      <div className="relative mt-1.5 h-3 rounded-sm bg-[#e1e5ea]">
        <div className="absolute inset-y-0 left-0 rounded-sm opacity-35" style={{ width: at(a.min), background: colour }} />
        <div className="absolute inset-y-0 left-0 rounded-sm" style={{ width: at(gone), background: colour }} />
        <div className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: at(a.target) }} />
      </div>
      <p className="relative mt-1.5 h-5 text-[14px] text-muted">
        <span className="absolute -translate-x-full whitespace-nowrap" style={{ left: at(a.target) }}>target {a.target} min</span>
      </p>
    </div>
  );
}

export function RouteChoice({ call }: { call: Call }) {
  const { act } = useSimulation();
  if (!call.routes) return null;
  const same = overlap(call.routes) > 0.9;
  const plans: Plan[] = same ? ['A'] : ['A', 'B'];
  return (
    <div>
      <div className="grid gap-2">
        {plans.map((p) => {
          const r = call.routes![p];
          const facts = [
            km(r.km),
            r.delayMin >= 0.5 && `${mins(r.delayMin)} of it traffic`,
            r.narrowKm >= 0.1 && `${km(r.narrowKm)} on narrow lanes`,
            r.hotspots.length > 0 && `passes ${r.hotspots.join(', ')}`,
          ].filter(Boolean);
          return (
            <button key={p} className="choice" aria-pressed={same || call.plan === p} onClick={() => act({ type: 'choosePlan', callId: call.id, plan: p })}>
              <span className="flex justify-between gap-3 font-semibold">
                <span>{p}. {r.via.join(', ') || 'Local roads'}</span>
                <span className="whitespace-nowrap">{mins(r.min)}</span>
              </span>
              <span className="text-[14px] text-muted">{facts.join(', ')}</span>
            </button>
          );
        })}
      </div>
      {same && <p className="mt-1.5 text-[14px] text-muted">There is no useful alternative to this road.</p>}
    </div>
  );
}

/** What the crew and doctors need at a glance, with the paperwork folded away. */
export function PatientFacts({ patient: p }: { patient: Patient }) {
  const allergy = p.allergies && p.allergies !== 'None known';
  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        <div className="box px-3 py-2"><span className="text-[14px] text-muted">Blood group</span><br /><strong className="text-[18px]">{p.bloodGroup}</strong></div>
        <div className={`box px-3 py-2 ${allergy ? '!border-red !bg-red-soft' : ''}`}><span className="text-[14px] text-muted">Allergies</span><br /><strong className={`text-[18px] ${allergy ? 'text-red' : ''}`}>{p.allergies || 'Not given'}</strong></div>
      </div>
      <details className="mt-3">
        <summary className="link">Contact, ID and insurance</summary>
        <dl className="facts mt-2">
          <dt>Phone</dt><dd>{p.phone}</dd>
          <dt>Contact</dt><dd>{p.contact || 'Not given'}</dd>
          <dt>Insurance</dt><dd>{p.insurer || 'Not given'}{p.policyNo && `, ${p.policyNo}`}</dd>
          <dt>Aadhaar</dt><dd>{p.aadhaar || 'Not given'}</dd>
          <dt>ABHA</dt><dd>{p.abha || 'Not given'}</dd>
        </dl>
      </details>
    </div>
  );
}

const W = 320;
const H = 72;

function Trend({ data, field, label, unit, range, abnormal }: {
  data: Vitals[]; field: 'heartRate' | 'spo2'; label: string; unit: string; range: [number, number]; abnormal: (n: number) => boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = data[hover ?? data.length - 1] ?? data[data.length - 1];
  const x = (i: number) => (data.length > 1 ? (i / (data.length - 1)) * (W - 8) + 4 : W / 2);
  const y = (n: number) => H - 6 - ((n - range[0]) / (range[1] - range[0])) * (H - 12);
  const value = shown[field];
  const mark = hover !== null && hover < data.length ? hover : data.length - 1;
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="text-muted">{label}</span>
        {hover !== null && <span className="text-[14px] text-muted">{clock(shown.at)}</span>}
      </div>
      <div className={`text-[32px] font-semibold leading-tight ${abnormal(value) ? 'text-red' : ''}`}>
        {value}<span className="ml-1 text-[15px] font-normal text-muted">{unit}{abnormal(value) && (field === 'spo2' ? ', low' : ', high')}</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full" role="img" aria-label={`${label} trend, now ${data[data.length - 1][field]} ${unit}`}
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setHover(Math.max(0, Math.min(data.length - 1, Math.round(((e.clientX - r.left) / r.width) * (data.length - 1)))));
        }}
      >
        {[range[0], range[1]].map((n) => (
          <g key={n}>
            <line x1="0" x2={W} y1={y(n)} y2={y(n)} stroke="#e1e5ea" />
            <text x={W} y={y(n) + (n === range[0] ? -4 : 14)} textAnchor="end" fontSize="14" fill="#566171">{n}</text>
          </g>
        ))}
        <polyline points={data.map((v, i) => `${x(i)},${y(v[field])}`).join(' ')} fill="none" stroke="#0b2c5d" strokeWidth="2" strokeLinejoin="round" />
        {hover !== null && <line x1={x(mark)} x2={x(mark)} y1="0" y2={H} stroke="#aab3bf" />}
        <circle cx={x(mark)} cy={y(data[mark][field])} r="4" fill="#0b2c5d" stroke="#fff" strokeWidth="2" />
      </svg>
    </div>
  );
}

export function VitalsPanel({ vitals }: { vitals: Vitals[] }) {
  const last = vitals.at(-1);
  if (!last) return <p className="text-muted">Readings start when the crew reaches the patient.</p>;
  return (
    <div>
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        <Trend data={vitals} field="heartRate" label="Heart rate" unit="bpm" range={[60, 140]} abnormal={(n) => n > 110} />
        <Trend data={vitals} field="spo2" label="Oxygen saturation" unit="%" range={[85, 100]} abnormal={(n) => n < 94} />
      </div>
      <p className="mt-3">
        Blood pressure <strong>{last.systolic}/{last.diastolic}</strong>, respiratory rate <strong>{last.respRate}</strong>
      </p>
      <p className="mt-1 text-[14px] text-muted">Simulated monitor, last reading {clock(last.at)}</p>
    </div>
  );
}
