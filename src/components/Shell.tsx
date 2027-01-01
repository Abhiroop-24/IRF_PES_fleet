import { useState, type ReactNode } from 'react';
import { ACCOUNTS } from '../data/seed';
import { clock, MODE_LABEL } from '../format';
import { useSimulation } from '../simulation';
import type { TrafficMode } from '../types';
import { GuidedDemo } from './GuidedDemo';

const SPEEDS = [1, 10, 30, 60];
const MODES: TrafficMode[] = ['NORMAL', 'RUSH', 'LATE_NIGHT'];

/** Header for switching screens, the screen itself, and a separate bar that drives the simulation. */
export function Shell({ children }: { children: ReactNode }) {
  const { state, account, act, signIn, signOut, guided, tab } = useSimulation();
  const { notice } = state;
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center gap-x-6 bg-navy px-5 text-white">
        <strong className="py-2.5 text-[18px]">PES SHRS</strong>
        <nav aria-label="View as" className="hidden self-stretch lg:flex">
          {ACCOUNTS.map((a) => (
            <button
              key={a.id}
              aria-current={a.id === account?.id ? 'page' : undefined}
              className={`border-b-[3px] px-3.5 pt-[3px] ${a.id === account?.id ? 'border-orange font-semibold' : 'border-transparent text-white/80 hover:bg-white/10 hover:text-white'}`}
              onClick={() => signIn(a.id)}
            >
              {a.title}
            </button>
          ))}
        </nav>
        <select
          aria-label="View as" value={account?.id} onChange={(e) => signIn(e.target.value)}
          className="min-w-0 flex-1 rounded border border-white/40 bg-navy px-2 py-1.5 lg:hidden"
        >
          {ACCOUNTS.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
        </select>
        <div className="ml-auto flex items-center gap-4 whitespace-nowrap">
          <span className="hidden text-white/80 md:inline">{account?.name}</span>
          <button className="py-2.5 underline underline-offset-2" onClick={signOut}>Sign out</button>
        </div>
      </header>
      {guided && <GuidedDemo />}

      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* A new screen starts at the top. */}
        <main key={`${account?.id}/${tab}`} id="screen" className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</main>
        <div aria-live="polite" className="pointer-events-none absolute inset-x-0 bottom-9 z-20 flex justify-center px-3">
          {/* Dispatch messages are for control and partners. Crews, doctors and callers see their own call change. */}
          {notice && !guided && (account?.role === 'ADMIN' || account?.role === 'PARTNER') && (
            <div className={`pointer-events-auto flex max-w-[600px] items-start gap-4 rounded px-4 py-2.5 text-white shadow-lg ${notice.level === 'alert' ? 'bg-red' : 'bg-ink'}`}>
              <span>{notice.text}</span>
              <button className="underline underline-offset-2" onClick={() => act({ type: 'dismissNotice' })}>Dismiss</button>
            </div>
          )}
        </div>
      </div>
      <DemoBar />
    </div>
  );
}

function DemoBar() {
  const { state, act, speed, setSpeed, reset, guided, setGuided, phones } = useSimulation();
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(speed || 10);
  const play = (s: number) => { setRunning(s); setSpeed(s); };
  return (
    <section aria-label="Simulation controls" className="flex flex-wrap items-center gap-x-6 gap-y-2 bg-ink px-5 py-2 text-[14px] text-white">
      <span className="flex items-center gap-3">
        <button className="dark-btn w-[76px]" onClick={() => (speed ? (setRunning(speed), setSpeed(0)) : setSpeed(running))}>{speed ? 'Pause' : 'Play'}</button>
        <span>
          <span className="hidden text-white/70 sm:inline">Simulated time </span>
          <strong className="inline-block w-[4.7em] text-[16px]">{clock(state.now)}</strong>
        </span>
      </span>
      <button className="dark-btn ml-auto lg:hidden" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide controls' : 'Controls'}</button>
      <div className={`${open ? 'flex' : 'hidden'} w-full flex-wrap items-center gap-x-6 gap-y-2.5 lg:flex lg:w-auto lg:flex-1`}>
        <span className="flex items-center gap-2" role="group" aria-label="Clock speed">
          <span className="text-white/70">Speed</span>
          <span className="seg">
            {SPEEDS.map((s) => <button key={s} aria-pressed={speed === s} onClick={() => play(s)}>{s}×</button>)}
          </span>
        </span>
        <span className="flex items-center gap-2" role="group" aria-label="Traffic">
          <span className="text-white/70">Traffic</span>
          <span className="seg">
            {MODES.map((m) => <button key={m} aria-pressed={state.mode === m} onClick={() => act({ type: 'setMode', mode: m })}>{MODE_LABEL[m]}</button>)}
          </span>
        </span>
        <span className="flex items-center gap-4 lg:ml-auto">
          {phones.on && <span>{phones.count} {phones.count === 1 ? 'phone' : 'phones'} connected</span>}
          {!guided && <button className="dark-btn" onClick={() => { setOpen(false); setGuided(true); }}>Guided demo</button>}
          <button className="dark-btn" onClick={reset}>Reset demo</button>
        </span>
      </div>
    </section>
  );
}
