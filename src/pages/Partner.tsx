import { FleetManager } from '../components/FleetManager';
import { clock, rupees } from '../format';
import { GPS_LOSS_RUPEES, LATE_RUPEES_PER_MIN } from '../sim/state';
import { useSimulation } from '../simulation';

export function Partner() {
  const { state, account } = useSimulation();
  const fleet = state.vehicles.filter((v) => v.partner === account!.partner);
  const penalties = state.penalties.filter((p) => fleet.some((v) => v.id === p.vehicleId));
  const total = penalties.reduce((s, p) => s + p.rupees, 0);
  return (
    <div className="grid gap-8 px-5 py-5">
      <h1>{account!.partner}</h1>
      <FleetManager partner={account!.partner} />
      <section className="max-w-[760px]">
        <h2>Deductions{total > 0 && `: ${rupees(total)}`}</h2>
        <p className="mt-1 text-muted">
          {rupees(LATE_RUPEES_PER_MIN)} for each minute past the response target, counted from when the vehicle was given the call, and {rupees(GPS_LOSS_RUPEES)} each time GPS is lost. Both
          rates follow the NHM 2026 framework cited in our North India review and are not agreed contract terms.
        </p>
        {penalties.length ? (
          <table className="table mt-2">
            <thead><tr><th>Time</th><th>Vehicle</th><th>Reason</th><th className="num">Amount</th></tr></thead>
            <tbody>
              {penalties.map((p, i) => (
                <tr key={i}><td>{clock(p.at)}</td><td>{fleet.find((v) => v.id === p.vehicleId)?.callSign}</td><td>{p.reason}</td><td className="num">{rupees(p.rupees)}</td></tr>
              ))}
            </tbody>
          </table>
        ) : <p className="mt-2">None so far.</p>}
      </section>
    </div>
  );
}
