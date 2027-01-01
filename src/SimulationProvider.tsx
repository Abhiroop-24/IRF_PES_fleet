import { useEffect, useReducer, useState, type ReactNode } from 'react';
import { ACCOUNTS, initialState } from './data/seed';
import { reducer, type Action } from './sim/state';
import { usePhoneHost } from './phone/host';
import { SimulationContext, type ControlTab, type Simulation } from './simulation';
import type { State } from './types';

const STORE = 'pes-dispatch-v6';
const ACCOUNT = 'pes-dispatch-account';
const TICK_MS = 250;
const MAX_STEP_MS = 1000;

function load(): State {
  try {
    const saved = localStorage.getItem(STORE);
    if (saved) return JSON.parse(saved) as State;
  } catch {
    // Unreadable or blocked storage: start fresh.
  }
  // Nothing moves until someone asks for an ambulance.
  return initialState(Date.now(), false);
}

export function SimulationProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, null, load);
  const [speed, setSpeed] = useState(10);
  const [accountId, setAccountId] = useState(() => sessionStorage.getItem(ACCOUNT));
  const [tab, setTab] = useState<ControlTab>('Live');
  const [guided, setGuided] = useState(false);
  const phones = usePhoneHost(state, (input) => dispatch({ type: 'createCall', actor: 'Phone', input }));
  const account = ACCOUNTS.find((a) => a.id === accountId) ?? null;

  useEffect(() => {
    if (!speed || !account) return;
    const timer = setInterval(() => {
      // Small steps keep the recorded times accurate at high speed.
      for (let left = TICK_MS * speed; left > 0; left -= MAX_STEP_MS) {
        dispatch({ type: 'tick', actor: 'Clock', ms: Math.min(left, MAX_STEP_MS) });
      }
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [speed, account]);

  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify({ ...state, notice: null }));
    } catch {
      // Storage full or blocked: the demo still works, it just will not survive a reload.
    }
  }, [state]);

  const noticeId = state.notice?.id;
  useEffect(() => {
    if (!noticeId) return;
    const timer = setTimeout(() => dispatch({ type: 'dismissNotice', actor: 'Clock' }), 7000);
    return () => clearTimeout(timer);
  }, [noticeId]);

  const value: Simulation = {
    state,
    account,
    act: (action) => dispatch({ ...action, actor: account?.name ?? 'System' } as Action),
    run: dispatch,
    signIn: (raw) => {
      const found = ACCOUNTS.find((a) => a.id === raw.trim().toUpperCase());
      if (!found) return false;
      sessionStorage.setItem(ACCOUNT, found.id);
      setAccountId(found.id);
      return true;
    },
    signOut: () => {
      setGuided(false);
      sessionStorage.removeItem(ACCOUNT);
      setAccountId(null);
    },
    speed,
    setSpeed,
    reset: () => {
      setGuided(false);
      dispatch({ type: 'reset', actor: 'System', state: initialState(Date.now(), false) });
    },
    tab,
    setTab,
    guided,
    setGuided,
    phones,
  };
  return <SimulationContext value={value}>{children}</SimulationContext>;
}
