import { useMemo } from 'react';
import { HOTSPOTS, PLACES } from '../../data/places';
import { km, MODE_LABEL } from '../../format';
import { nearestNode, ROAD_CLASSES } from '../../map/network';
import { share as shareWithin, soonestArrival, zoneNodes } from '../../sim/coverage';
import { zoneKm } from '../../sim/dispatch';
import { useSimulation } from '../../simulation';
import type { TrafficMode } from '../../types';

const MODES: TrafficMode[] = ['NORMAL', 'RUSH', 'LATE_NIGHT'];
const LIMITS = [8, 10, 12];

export function Coverage() {
  const { state } = useSimulation();
  const { settings } = state;
  const fleet = state.vehicles.filter((v) => v.type !== 'BIKE').map((v) => `${v.home}/${v.turnoutSec}`).join(';');

  // Soonest arrival at every junction, with every ambulance waiting at its staging point.
  const soonest = useMemo(() => {
    const posts = fleet.split(';').map((f) => f.split('/')).map(([home, turnout]) => ({ home, turnoutSec: Number(turnout) }));
    return Object.fromEntries(MODES.map((mode) => [mode, soonestArrival(posts, mode, settings)])) as Record<TrafficMode, Float64Array>;
  }, [fleet, settings]);

  const inZone = useMemo(() => zoneNodes(settings.radiusKm), [settings.radiusKm]);
  const share = (mode: TrafficMode, limit: number) => Math.round(100 * shareWithin(soonest[mode], inZone, limit));
  const places = PLACES.filter((p) => p.id !== 'HOSPITAL').map((p) => ({ p, node: nearestNode(p) })).sort((a, b) => zoneKm(a.node) - zoneKm(b.node));

  return (
    <div className="grid gap-10 px-5 py-5 xl:grid-cols-2">
      <div className="grid content-start gap-8">
        <section>
          <h2>How much of the zone can we reach in time?</h2>
          <p className="mt-1 max-w-[62ch] text-muted">
            Share of road junctions within {settings.radiusKm} km that the nearest ambulance reaches, if every ambulance starts at its
            staging point. Includes crew boarding time.
          </p>
          <table className="table mt-2 max-w-[520px]">
            <thead><tr><th>Traffic</th>{LIMITS.map((l) => <th key={l} className="num">within {l} min</th>)}</tr></thead>
            <tbody>
              {MODES.map((m) => (
                <tr key={m}><td>{MODE_LABEL[m]}</td>{LIMITS.map((l) => <td key={l} className="num text-[24px] font-semibold">{share(m, l)}%</td>)}</tr>
              ))}
            </tbody>
          </table>
        </section>

        <section>
          <h2>Assumptions</h2>
          <p className="mt-1 max-w-[62ch] text-muted">
            These drive every time on this page. The speeds and slowdowns are estimates and have not been checked against GPS or
            traffic data.
          </p>
          <table className="table mt-2 max-w-[520px]">
            <thead><tr><th>Road</th><th className="num">Clear road</th><th className="num">Rush hour</th><th className="num">Late night</th></tr></thead>
            <tbody>
              {ROAD_CLASSES.map((r) => (
                <tr key={r.name}><td>{r.name}</td><td className="num">{r.kmh} km/h</td><td className="num">{r.rush}× as long</td><td className="num">{r.lateNight === 1 ? 'same' : `${r.lateNight}× as long`}</td></tr>
              ))}
            </tbody>
          </table>
        </section>

        <section>
          <h2>Hotspots</h2>
          <p className="mt-1 max-w-[62ch] text-muted">
            Roads within 250 m take 1.5× as long while a hotspot is active. These are placeholders picked from the road layout, not crash records.
          </p>
          <table className="table mt-2">
            <thead><tr><th>Place</th><th>Active</th><th>Why</th></tr></thead>
            <tbody>
              {HOTSPOTS.map((h) => (
                <tr key={h.id}><td className="font-semibold">{h.name}</td><td>{h.activeIn.length === 3 ? 'Always' : h.activeIn.map((m) => MODE_LABEL[m]).join(', ')}</td><td>{h.reason}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <section>
        <h2>Soonest arrival by place</h2>
        <p className="mt-1 text-muted">Minutes. Red is over 8, the target for critical calls.</p>
        <table className="table mt-2">
          <thead><tr><th>Place</th><th className="num">From hospital</th>{MODES.map((m) => <th key={m} className="num">{MODE_LABEL[m]}</th>)}</tr></thead>
          <tbody>
            {places.map(({ p, node }) => {
              const out = zoneKm(node) > settings.radiusKm;
              return (
                <tr key={p.id} className={out ? 'text-muted' : ''}>
                  <td>{p.name}</td>
                  <td className="num">{km(zoneKm(node))}</td>
                  {out ? <td colSpan={3} className="num">Outside the zone</td> : MODES.map((m) => {
                    const t = soonest[m][node];
                    return <td key={m} className={`num ${t > 8 ? 'font-semibold text-red' : ''}`}>{t.toFixed(1)}</td>;
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
