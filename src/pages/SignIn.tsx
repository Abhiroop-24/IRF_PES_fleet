import { useState } from 'react';
import logo from '../assets/pes-university.png';
import { ACCOUNTS } from '../data/seed';
import { useSimulation } from '../simulation';
import type { Role } from '../types';

const DOES: Record<Role, string> = {
  ADMIN: 'Watches calls and vehicles, manages the fleet, reads the log',
  CALLER: 'Requests an ambulance and follows it',
  DRIVER: 'Sees the assigned call, picks a route, reports a breakdown',
  PARAMEDIC: 'Signs on for duty, reads vitals, starts transport',
  EMERGENCY_DEPT: 'Prepares for arrivals and signs for the patient',
  PARTNER: 'Registers partner vehicles and crew, sees deductions',
};

export function SignIn() {
  const { signIn, setGuided } = useSimulation();
  const [id, setId] = useState('');
  const [failed, setFailed] = useState(false);
  return (
    <div className="h-dvh overflow-y-auto">
      <div className="mx-auto max-w-[960px] px-5 py-12">
        <img src={logo} alt="PES University" className="mb-8 h-[88px] w-auto" />
        <h1 className="!text-[32px]">Ambulance dispatch for PES Hospital, Electronic City</h1>
        <p className="mt-2 max-w-[60ch] text-muted">
          A working prototype from the PES University IRF project. Vehicles, patients and traffic are simulated on the real
          road network within 5 km of the hospital.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button className="btn btn-main btn-big" onClick={() => { signIn('PES-PAT-101'); setGuided(true); }}>Start the guided demo</button>
          <span className="text-muted">One call from request to handover, about two minutes. It restarts the simulation.</span>
        </div>

        <h2 className="mt-10">Or open a screen yourself</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ACCOUNTS.map((a) => (
            <button key={a.id} className="choice !p-4" onClick={() => signIn(a.id)}>
              <span className="block text-[18px] font-semibold text-navy">{a.title}</span>
              <span className="text-muted">{DOES[a.role]}</span>
            </button>
          ))}
        </div>

        <details className="mt-8">
          <summary className="link">Sign in with a user ID</summary>
        <form
          className="mt-3"
          onSubmit={(e) => {
            e.preventDefault();
            setFailed(!signIn(id));
          }}
        >
          <label htmlFor="user" className="mb-1 block font-semibold">User ID</label>
          <div className="flex max-w-[420px] gap-2">
            <input id="user" className="input" autoComplete="username" value={id} onChange={(e) => { setId(e.target.value); setFailed(false); }} aria-describedby="user-error" />
            <button className="btn whitespace-nowrap">Sign in</button>
          </div>
          <p id="user-error" className="mt-1.5 text-red">{failed && 'No account has that ID. Use one of those below.'}</p>
        </form>
          <p className="text-muted">{ACCOUNTS.map((a) => a.id).join(', ')}</p>
        </details>
      </div>
    </div>
  );
}
