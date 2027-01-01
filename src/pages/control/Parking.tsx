import { useMemo, useState } from 'react';
import { MapView } from '../../components/MapView';
import { placeById } from '../../data/places';
import { MODE_LABEL } from '../../format';
import { homeNode, share, soonestArrival, suggestParking, zoneNodes } from '../../sim/coverage';
import { useSimulation } from '../../simulation';
import type { Vehicle } from '../../types';

const LIMITS = [8, 10, 12];

export function Parking() {
  const { state, act } = useSimulation();
  const { mode, settings } = state;
  const [limit, setLimit] = useState(10);
  // Vehicles change on every tick; only what affects the plan should recalculate it.
  const key = state.vehicles.filter((v) => v.type !== 'BIKE').map((v) => `${v.id}/${v.callSign}/${v.home}/${v.turnoutSec}`).join(';');
  const result = useMemo(() => {
    const units = key.split(';').map((k) => k.split('/')).map(([id, callSign, home, turnout]) => ({ id, callSign, home, turnoutSec: Number(turnout) }));
    const zone = zoneNodes(settings.radiusKm);
    const { homes } = suggestParking(units.map((u) => ({ ...u, type: 'ALS' }) as Vehicle), mode, settings, limit);
    const layout = (home: (u: (typeof units)[number]) => string) => {
      const minutes = soonestArrival(units.map((u) => ({ home: home(u), turnoutSec: u.turnoutSec })), mode, settings);
      return {
        reach: { minutes, limit, nodes: zone },
        percent: Math.round(100 * share(minutes, zone, limit)),
        posts: units.map((u) => ({ id: u.id, label: u.callSign, node: homeNode(home(u)) })),
      };
    };
    return { units, homes, now: layout((u) => u.home), best: layout((u) => homes[u.id]) };
  }, [key, mode, settings, limit]);
  const { units, homes, now, best } = result;
  const same = units.every((u) => homes[u.id] === u.home) || best.percent <= now.percent;

  return (
    <div className="grid content-start gap-6 px-5 py-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2>Where should the ambulances wait?</h2>
          <p className="mt-1 max-w-[75ch] text-muted">
            The suggestion tries the named landmarks in the zone and keeps the set that reaches the most road junctions in time,
            in {MODE_LABEL[mode].toLowerCase()} traffic. It assumes every ambulance is free, and does not check whether parking is allowed there.
          </p>
        </div>
        <label>
          Time limit
          <select className="input mt-1" value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
            {LIMITS.map((l) => <option key={l} value={l}>{l} minutes</option>)}
          </select>
        </label>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {([['Now', now], ['Suggested', best]] as const).map(([title, side]) => (
          <section key={title}>
            <h3 className="text-[17px]">{title}: <span className="text-[22px]">{side.percent}%</span> <span className="font-normal text-muted">of the zone within {limit} min</span></h3>
            <MapView reach={side.reach} posts={side.posts} className="mt-2 h-[420px] border border-line" />
          </section>
        ))}
      </div>

      <section>
        <table className="table max-w-[640px]">
          <thead><tr><th>Ambulance</th><th>Waits now at</th><th>Suggested</th></tr></thead>
          <tbody>
            {units.map((u) => (
              <tr key={u.id}>
                <td className="font-semibold">{u.callSign}</td>
                <td>{placeById(u.home).name}</td>
                <td>{homes[u.id] === u.home ? <span className="text-muted">Stay</span> : placeById(homes[u.id]).name}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-3 flex items-center gap-4">
          <button className="btn btn-main" disabled={same} onClick={() => act({ type: 'setHomes', homes })}>Move the ambulances</button>
          <span className="text-muted">{same ? 'They already wait in the best places found.' : 'Free ambulances drive there now. Reset demo puts them back.'}</span>
        </div>
      </section>
    </div>
  );
}
