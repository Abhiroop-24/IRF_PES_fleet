import { useMemo, useState } from 'react';
import { DEFAULT_SETTINGS } from '../../data/seed';
import { placeById, PLACES } from '../../data/places';
import { km, MODE_LABEL, TRIAGE_LABEL } from '../../format';
import { nearestNode } from '../../map/network';
import { rankVehicles, TARGET_MIN, TRIAGE_FACTOR, zoneKm } from '../../sim/dispatch';
import { useSimulation } from '../../simulation';
import type { Settings, Triage } from '../../types';

const SLIDERS: [keyof Settings, string, number, number, number][] = [
  ['etaWeight', 'Arrival time weight', 0, 2, 0.1],
  ['distanceWeight', 'Distance weight', 0, 2, 0.05],
  ['delayWeight', 'Traffic delay weight', 0, 2, 0.1],
  ['alsBonus', 'ALS bonus on critical calls', 0, 6, 0.5],
  ['peakSeverity', 'Traffic severity', 0, 2, 0.1],
  ['radiusKm', 'Service radius, km', 2, 6, 0.5],
];

export function Scoring() {
  const { state, act } = useSimulation();
  const [placeId, setPlaceId] = useState('SINGASANDRA');
  const [triage, setTriage] = useState<Triage>('RED');
  const node = useMemo(() => nearestNode(placeById(placeId)), [placeId]);

  // Ranking runs a dozen route searches, so redo it when a vehicle changes state, not on every clock tick.
  const key = state.vehicles.map((v) => [v.id, v.status, v.gpsOn, v.node, !!v.trip].join()).join(';');
  const ranked = useMemo(
    () => rankVehicles(state, node, triage),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, node, triage, state.mode, state.settings, state.paramedics],
  );
  const target = TARGET_MIN[triage];
  const outside = zoneKm(node) > state.settings.radiusKm;
  const ready = outside ? [] : ranked.filter((c) => !c.blocked);
  const pick = ready.find((c) => c.arrivalMin <= target) ?? ready.toSorted((a, b) => a.arrivalMin - b.arrivalMin)[0];

  return (
    <div className="grid gap-8 px-5 py-5 lg:grid-cols-[280px_minmax(0,1fr)]">
      <section>
        <h2>Settings</h2>
        <p className="mb-4 text-muted">Changes apply to the next dispatch.</p>
        <div className="grid gap-4">
          {SLIDERS.map(([field, label, min, max, step]) => (
            <label key={field} className="block">
              <span className="flex justify-between"><span>{label}</span><strong>{state.settings[field]}</strong></span>
              <input
                type="range" className="w-full accent-navy" min={min} max={max} step={step} value={state.settings[field]}
                onChange={(e) => act({ type: 'setSettings', settings: { ...state.settings, [field]: Number(e.target.value) } })}
              />
            </label>
          ))}
        </div>
        <button className="btn mt-4" onClick={() => act({ type: 'setSettings', settings: DEFAULT_SETTINGS })}>Restore defaults</button>
      </section>

      <section className="min-w-0">
        <h2>Which vehicle would go?</h2>
        <div className="mt-3 flex flex-wrap gap-4">
          <label>Pickup
            <select className="input mt-1" value={placeId} onChange={(e) => setPlaceId(e.target.value)}>
              {PLACES.filter((p) => p.id !== 'HOSPITAL').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label>Priority
            <select className="input mt-1" value={triage} onChange={(e) => setTriage(e.target.value as Triage)}>
              {(Object.keys(TRIAGE_LABEL) as Triage[]).map((t) => <option key={t} value={t}>{TRIAGE_LABEL[t]}</option>)}
            </select>
          </label>
        </div>
        <p className="mt-4 text-[17px]">
          {pick
            ? <><strong>{pick.vehicle.callSign}</strong>, arriving in {pick.arrivalMin.toFixed(1)} min. The target is {target} min{pick.arrivalMin > target && ', so it will be late'}.</>
            : <><strong>108/112.</strong> {outside ? `The pickup is ${km(zoneKm(node))} away, outside the zone.` : 'No PES ambulance is free.'}</>}
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Vehicle</th><th className="num">Route A</th><th className="num">Route B</th><th className="num">Arrival</th>
                <th className="num">Time</th><th className="num">+ Distance</th><th className="num">+ Delay</th><th className="num">+ Reserve</th><th className="num">− ALS</th>
                <th className="num">= Score</th><th></th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((c) => (
                <tr key={c.vehicle.id} className={c.blocked ? 'text-muted' : c === pick ? 'bg-navy-soft' : ''}>
                  <td className="whitespace-nowrap font-semibold">{c.vehicle.callSign}</td>
                  {(['A', 'B'] as const).map((p) => (
                    <td key={p} className={`num whitespace-nowrap ${c.plan === p ? 'font-semibold' : 'text-muted'}`}>{c.routes[p].min.toFixed(1)} min</td>
                  ))}
                  <td className="num whitespace-nowrap">{c.arrivalMin.toFixed(1)} min</td>
                  {[c.parts.eta, c.parts.distance, c.parts.delay, c.parts.reserve, c.parts.als].map((n, i) => <td key={i} className="num">{n.toFixed(1)}</td>)}
                  <td className="num font-semibold">{c.score.toFixed(1)}</td>
                  <td className="!pr-3">{c.blocked ?? (c.arrivalMin > target ? 'Misses the target' : '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-5 grid max-w-[72ch] gap-2 text-muted">
          <p>
            The lowest score goes, out of the vehicles that are ready and can meet the target. If none can, the quickest goes. Arrival is crew boarding time plus
            the chosen route in {MODE_LABEL[state.mode].toLowerCase()} traffic. It is multiplied by {TRIAGE_FACTOR.RED} for critical
            calls and {TRIAGE_FACTOR.ORANGE} for urgent ones.
          </p>
          <p>
            Route A is the fastest. Route B avoids A's roads, narrow lanes and active hotspots where it can. The dispatcher picks B
            only if it is an easier road and costs no more than a minute.
          </p>
        </div>
      </section>
    </div>
  );
}
