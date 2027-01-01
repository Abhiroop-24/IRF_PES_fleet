import { useState } from 'react';
import { clock } from '../../format';
import { firstBrokenEntry } from '../../sim/log';
import { useSimulation } from '../../simulation';

// Figures are from the team's South India EMS review.
const LESSONS = [
  ['Karnataka’s software recorded every chute time as one minute. GIS data showed only 15% of vehicles left that fast.', 'Times are written by vehicle movement. Nobody can type one in.'],
  ['Karnataka’s auditors counted 1,81,217 double dispatches.', 'A vehicle on a call cannot be assigned to another.'],
  ['Handover delays over 15 minutes cost Karnataka 1.75 lakh ambulance hours.', 'The emergency department is alerted at assignment, and handover is timed.'],
  ['Karnataka had 25% of its fleet under maintenance in 2025 and kept no uptime records.', 'Uptime is tracked per vehicle. One due for service leaves the pool.'],
  ['Crews in Kerala and Karnataka went on strike over unpaid salaries.', 'Overdue pay shows in the fleet list. The software cannot fix it.'],
  ['Andhra Pradesh has had four operators in 20 years, each switch resetting records.', 'The hospital keeps the dispatch system and its data.'],
];

export function Log() {
  const { state } = useSimulation();
  const [find, setFind] = useState('');
  const [alerts, setAlerts] = useState(false);
  const words = find.trim().toLowerCase();
  const shown = state.log.filter((e) => (!alerts || e.level !== 'info') && (!words || `${e.actor} ${e.text}`.toLowerCase().includes(words))).reverse();
  const broken = firstBrokenEntry(state.log);
  return (
    <div className="grid gap-10 px-5 py-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section className="min-w-0">
        <h2>Event log</h2>
        <p className={`mt-1 max-w-[70ch] ${broken ? 'text-red' : 'text-muted'}`}>
          {broken
            ? `Entry ${broken} does not match its checksum. It, or one before it, has been changed.`
            : 'Each entry’s checksum covers the one before it, so a later edit would show. All entries match.'}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <input type="search" aria-label="Search the log" className="input max-w-[320px]" placeholder="Search, for example C-001" value={find} onChange={(e) => setFind(e.target.value)} />
          <label className="flex items-center gap-2"><input type="checkbox" className="size-4" checked={alerts} onChange={(e) => setAlerts(e.target.checked)} /> Only warnings and alerts</label>
          <span className="text-muted">{shown.length} of {state.log.length}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="table mt-2">
            <thead><tr><th>Time</th><th>By</th><th>Event</th><th>Checksum</th></tr></thead>
            <tbody>
              {shown.map((e) => (
                <tr key={e.id}>
                  <td>{clock(e.at)}</td>
                  <td className="whitespace-nowrap">{e.actor}</td>
                  <td className={e.level === 'alert' ? 'text-red' : ''}>{e.text}</td>
                  <td className="text-muted">{e.sum.slice(-8)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid content-start gap-8">
        <section>
          <h2>What went wrong elsewhere</h2>
          <table className="table mt-1">
            <thead><tr><th>From our South India review</th><th>Here</th></tr></thead>
            <tbody>{LESSONS.map(([then, now]) => <tr key={then}><td>{then}</td><td>{now}</td></tr>)}</tbody>
          </table>
        </section>
        <section>
          <h2>What this prototype does not do</h2>
          <ul className="mt-2 grid list-disc gap-1.5 pl-5">
            <li>Contact 108 or 112. A handed-off caller still has to phone.</li>
            <li>Use live traffic, GPS or patient monitors. All three are simulated.</li>
            <li>Secure the log. It lives in this browser, and anyone who can rewrite all of it can recompute the checksums. That needs a server.</li>
            <li>Check Aadhaar, ABHA, insurance or licences with the issuing bodies.</li>
            <li>Work without a network in the field. Crews would need an SMS or radio fallback.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
