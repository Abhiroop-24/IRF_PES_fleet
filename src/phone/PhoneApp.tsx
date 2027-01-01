import { useEffect, useState } from 'react';
import { Brand } from '../components/Brand';
import { initialState } from '../data/seed';
import { Caller } from '../pages/Caller';
import { SimulationContext, type Simulation } from '../simulation';
import type { Account, Call, State } from '../types';
import { PHONE, type Shared } from './protocol';

const POLL_MS = 1000;
const ID = 'pes-dispatch-phone';

function phoneId(): string {
  try {
    const saved = sessionStorage.getItem(ID);
    if (saved) return saved;
  } catch { /* blocked storage: use a fresh id */ }
  // crypto.randomUUID is missing on plain http, which is how phones reach the laptop.
  const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
  try { sessionStorage.setItem(ID, id); } catch { /* as above */ }
  return id;
}

type Link = 'connecting' | 'on' | 'waiting' | 'lost' | 'full' | 'expired';
const LINK_TEXT: Record<Exclude<Link, 'on'>, string> = {
  connecting: 'Connecting to the control room…',
  waiting: 'The control room is not accepting phones right now. Keep this page open.',
  lost: 'Connection lost. Check that you are on the same Wi-Fi as the laptop.',
  full: 'Too many phones are connected. This page will keep trying.',
  expired: 'This link has expired. Scan the QR code again.',
};

/** The caller screen on someone's own phone. The laptop runs the simulation; this only shows it. */
export function PhoneApp({ code }: { code: string }) {
  const [id] = useState(phoneId);
  const [base] = useState(() => initialState(Date.now(), false));
  const [link, setLink] = useState<Link>('connecting');
  const [view, setView] = useState<{ shared: Shared; calls: Call[] } | null>(null);
  const [sent, setSent] = useState<{ status: 'sending' | 'failed'; after: string | undefined } | null>(null);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const res = await fetch(`/relay/phone?code=${encodeURIComponent(code)}&id=${id}`);
        if (stopped) return;
        if (res.status === 403) return setLink('expired');
        if (res.status === 503) setLink('full');
        else {
          const body = (await res.json()) as { on: boolean; shared: Shared; calls: Call[] };
          if (body.on && body.shared) setView({ shared: body.shared, calls: body.calls });
          setLink(body.on && body.shared ? 'on' : 'waiting');
        }
      } catch {
        if (stopped) return;
        setLink('lost');
      }
      timer = setTimeout(poll, POLL_MS);
    };
    void poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, [code, id]);

  // The request has arrived once a new call comes back.
  const newest = view?.calls[0]?.id;
  const sending = sent && sent.after === newest ? sent.status : null;
  useEffect(() => {
    if (sent?.status !== 'sending') return;
    const timer = setTimeout(() => setSent({ ...sent, status: 'failed' }), 8000);
    return () => clearTimeout(timer);
  }, [sent]);

  const account: Account = { id: PHONE + id, name: 'Phone', role: 'CALLER', title: 'Caller' };
  const state: State = { ...base, ...view?.shared, calls: view?.calls ?? [] };
  const nothing = () => {};
  const value: Simulation = {
    state,
    account,
    act: (action) => {
      if (action.type !== 'createCall' || sending === 'sending') return;
      const failed = () => setSent({ status: 'failed', after: newest });
      setSent({ status: 'sending', after: newest });
      fetch('/relay/phone', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, id, input: action.input }) })
        .then((res) => { if (!res.ok) failed(); }, failed);
    },
    run: nothing, signIn: () => false, signOut: nothing, speed: 1, setSpeed: nothing, reset: nothing,
    tab: 'Live', setTab: nothing, guided: false, setGuided: nothing,
    phones: { on: false, setOn: nothing, count: 0, links: [], problem: '' },
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex min-h-12 bg-navy text-white"><Brand /></header>
      {link !== 'on' && <p role="status" className="note">{LINK_TEXT[link]}</p>}
      {view && <SimulationContext value={value}><Caller /></SimulationContext>}
      {sending && (
        <p role="status" className={`fixed inset-x-3 bottom-3 z-20 rounded px-4 py-2.5 text-white shadow-lg ${sending === 'failed' ? 'bg-red' : 'bg-ink'}`}>
          {sending === 'failed' ? 'The request did not get through. Please try again.' : 'Sending to the control room…'}
        </p>
      )}
    </div>
  );
}
