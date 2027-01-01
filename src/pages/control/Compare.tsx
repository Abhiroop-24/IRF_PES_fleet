import { useEffect, useMemo, useState } from 'react';
import { MODE_LABEL } from '../../format';
import { suggestParking } from '../../sim/coverage';
import { TARGET_MIN } from '../../sim/dispatch';
import { HANDOVER_MIN, makeCalls, MIX, runStudy, SCENE_MIN, type Strategy, type StudyResult } from '../../sim/study';
import { useSimulation } from '../../simulation';
import type { State, TrafficMode } from '../../types';

const MODES: TrafficMode[] = ['RUSH', 'NORMAL', 'LATE_NIGHT'];
const RATES = [1, 2, 3];
const COUNT = 500;
const SLICE_MS = 24;

interface Row extends Strategy {
  label: string;
  note: string;
  colour?: string;
}

const fleetKey = (s: State) => s.vehicles.filter((v) => v.type !== 'BIKE').map((v) => `${v.id}/${v.home}/${v.turnoutSec}`).join(';');

export function Compare() {
  const { state } = useSimulation();
  const { settings } = state;
  const [mode, setMode] = useState<TrafficMode>('RUSH');
  const [perHour, setPerHour] = useState(2);
  const [seed, setSeed] = useState(1);
  const [finished, setFinished] = useState<{ key: object; results: Record<string, StudyResult> } | null>(null);
  const [progress, setProgress] = useState(0);
  // The fleet changes on every tick; restart only when something that matters does.
  const [start, setStart] = useState(() => state);
  if (fleetKey(start) !== fleetKey(state) || start.settings !== settings) setStart(state);

  const rows = useMemo((): Row[] => {
    const units = start.vehicles.filter((v) => v.type !== 'BIKE');
    // Ten minutes, like the Parking tab's default.
    const best = suggestParking(start.vehicles, mode, start.settings, 10).homes;
    const list: Row[] = [
      { id: 'hospital', label: 'All wait at the hospital', note: 'The first to arrive is sent', homes: Object.fromEntries(units.map((v) => [v.id, 'HOSPITAL'])), choose: 'basic', colour: '#8a6d00' },
      { id: 'spread', label: 'Spread out', note: 'The first to arrive is sent', homes: {}, choose: 'basic' },
      { id: 'scored', label: 'Spread out, with scoring', note: 'This app today', homes: {}, choose: 'dispatcher', colour: '#2f6fc4' },
    ];
    if (units.some((v) => best[v.id] !== v.home)) {
      list.push({ id: 'best', label: 'Suggested places, with scoring', note: 'From the Parking tab', homes: best, choose: 'dispatcher', colour: '#d9480f' });
    }
    return list;
  }, [start, mode]);

  const input = useMemo(() => ({ start, rows, mode, perHour, seed }), [start, rows, mode, perHour, seed]);
  useEffect(() => {
    const { start, rows, mode, perHour, seed } = input;
    const calls = makeCalls(COUNT, perHour, start.settings.radiusKm, seed);
    const done: Record<string, StudyResult> = {};
    let at = 0;
    let job = runStudy(start, calls, rows[0], mode);
    let timer: ReturnType<typeof setTimeout>;
    // Worked in short slices so the page stays responsive.
    const work = () => {
      const until = performance.now() + SLICE_MS;
      while (performance.now() < until) {
        const step = job.next();
        if (!step.done) {
          setProgress((at + step.value / COUNT) / rows.length);
          continue;
        }
        done[rows[at].id] = step.value;
        if (++at === rows.length) {
          setFinished({ key: input, results: done });
          setProgress(0);
          return;
        }
        job = runStudy(start, calls, rows[at], mode);
      }
      timer = setTimeout(work);
    };
    timer = setTimeout(work);
    return () => clearTimeout(timer);
  }, [input]);

  const results = finished?.key === input ? finished.results : null;
  const first = results?.hospital;
  const last = results?.[rows.at(-1)!.id];

  return (
    <div className="grid content-start gap-7 px-5 py-5">
      <div>
        <h2>Does it get there faster?</h2>
        <p className="mt-1 max-w-[80ch] text-muted">
          The same {COUNT} simulated calls are run with the same ambulances in each setup. Only where they wait, and how one is chosen, changes.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-4">
          <label>Traffic<select className="input mt-1" value={mode} onChange={(e) => setMode(e.target.value as TrafficMode)}>{MODES.map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}</select></label>
          <label>Calls per hour<select className="input mt-1" value={perHour} onChange={(e) => setPerHour(Number(e.target.value))}>{RATES.map((r) => <option key={r}>{r}</option>)}</select></label>
          <button className="btn" onClick={() => setSeed(seed + 1)}>Try {COUNT} different calls</button>
          <span className="pb-1.5 text-muted">Set {seed}</span>
        </div>
      </div>

      {!results || !first || !last ? (
        <div>
          <p>Running the calls… {Math.round(progress * 100)}%</p>
          <progress className="mt-1 w-full max-w-[420px]" value={progress} aria-label="Progress" />
        </div>
      ) : (
        <>
          <p className="max-w-[60ch] text-[20px] font-semibold leading-snug">
            Average arrival goes from {first.mean.toFixed(1)} to {last.mean.toFixed(1)} min. Calls reached on target go from{' '}
            {Math.round(first.onTarget * 100)}% to {Math.round(last.onTarget * 100)}%.
          </p>
          <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Curve rows={rows.filter((r) => r.colour)} results={results} />
            <div>
              <table className="table">
                <thead><tr><th>Setup</th><th className="num">Average</th><th className="num">Slowest 10% take over</th><th className="num">On target</th><th className="num">Critical on target</th></tr></thead>
                <tbody>
                  {rows.map((r) => {
                    const x = results[r.id];
                    return (
                      <tr key={r.id}>
                        <td><span className="font-semibold">{r.label}</span><br /><span className="text-[14px] text-muted">{r.note}</span></td>
                        <td className="num">{x.mean.toFixed(1)} min</td>
                        <td className="num">{x.slowTenth.toFixed(0)} min</td>
                        <td className="num">{Math.round(x.onTarget * 100)}%</td>
                        <td className="num">{Math.round(x.criticalOnTarget * 100)}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-3 max-w-[70ch]">
                Compare the two “spread out” rows to see what scoring adds over sending the first to arrive.
                {Math.abs(results.scored.mean - results.spread.mean) < 0.2 && ' Here it makes almost no difference: the gain comes from where the ambulances wait.'}
              </p>
            </div>
          </div>
        </>
      )}

      <section>
        <h3>What this assumes</h3>
        <p className="mt-1 max-w-[80ch] text-muted">
          Simulated, not measured. Calls come from random road junctions in the zone, {MIX.RED * 100}% critical, {MIX.ORANGE * 100}% urgent and{' '}
          {MIX.GREEN * 100}% non-urgent, with targets of {TARGET_MIN.RED}, {TARGET_MIN.ORANGE} and {TARGET_MIN.GREEN} minutes. Crews spend {SCENE_MIN} minutes with the patient and{' '}
          {HANDOVER_MIN} at the hospital. Arrival counts crew boarding and any wait for a free ambulance. Every call gets a PES
          ambulance here, even late; the live dispatcher would pass late ones to 108/112. Road speeds are the estimates in the Coverage tab.
        </p>
      </section>
    </div>
  );
}

const W = 640;
const H = 300;
const PAD = { l: 44, r: 12, t: 12, b: 40 };
const MAX_MIN = 30;

/** Share of calls reached within each number of minutes. */
function Curve({ rows, results }: { rows: Row[]; results: Record<string, StudyResult> }) {
  const [hover, setHover] = useState<number | null>(null);
  const x = (m: number) => PAD.l + (m / MAX_MIN) * (W - PAD.l - PAD.r);
  const y = (p: number) => H - PAD.b - p * (H - PAD.t - PAD.b);
  const within = (id: string, m: number) => results[id].response.filter((r) => r <= m).length / results[id].response.length;
  const steps = Array.from({ length: MAX_MIN * 2 + 1 }, (_, i) => i / 2);
  return (
    <figure>
      <figcaption className="font-semibold">Calls reached within a given time</figcaption>
      <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-[14px]">
        {rows.map((r) => (
          <span key={r.id} className="flex items-center gap-1.5">
            <span className="h-[3px] w-5" style={{ background: r.colour }} />
            {r.label}{hover !== null && <strong>{Math.round(within(r.id, hover) * 100)}%</strong>}
          </span>
        ))}
        {hover !== null && <span className="text-muted">within {hover} min</span>}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label="Share of calls reached by minutes since the call, for each setup. The table has the main figures."
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const m = ((((e.clientX - box.left) / box.width) * W - PAD.l) / (W - PAD.l - PAD.r)) * MAX_MIN;
          setHover(Math.max(0, Math.min(MAX_MIN, Math.round(m))));
        }}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((p) => (
          <g key={p}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(p)} y2={y(p)} stroke="#e1e5ea" />
            <text x={PAD.l - 7} y={y(p) + 4.5} textAnchor="end" fontSize="13" fill="#566171">{p * 100}%</text>
          </g>
        ))}
        {[0, 5, 10, 15, 20, 25, 30].map((m) => <text key={m} x={x(m)} y={H - PAD.b + 18} textAnchor="middle" fontSize="13" fill="#566171">{m}</text>)}
        <text x={(PAD.l + W - PAD.r) / 2} y={H - 4} textAnchor="middle" fontSize="13" fill="#566171">Minutes from call to arrival</text>
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={H - PAD.b} stroke="#aab3bf" />}
        {rows.map((r) => (
          <g key={r.id}>
            <polyline points={steps.map((m) => `${x(m)},${y(within(r.id, m))}`).join(' ')} fill="none" stroke={r.colour} strokeWidth="2.5" strokeLinejoin="round" />
            {hover !== null && <circle cx={x(hover)} cy={y(within(r.id, hover))} r="4.5" fill={r.colour} stroke="#fff" strokeWidth="2" />}
          </g>
        ))}
      </svg>
    </figure>
  );
}
