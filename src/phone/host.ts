import { useEffect, useRef, useState } from 'react';
import type { CallInput } from '../sim/state';
import type { State } from '../types';
import { PHONE, readRequest, shareState } from './protocol';

const POLL_MS = 1000;
const post = (body: unknown) =>
  fetch('/relay/host', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export interface PhoneHost {
  on: boolean;
  setOn: (on: boolean) => void;
  /** Phones seen in the last few seconds. */
  count: number;
  /** Addresses to put in the QR code. Empty when the server is not open to the network. */
  links: string[];
  problem: string;
}

/** Lets phones on the same Wi-Fi send requests into this window's simulation. */
export function usePhoneHost(state: State, receive: (input: CallInput) => void): PhoneHost {
  const [on, setOn] = useState(false);
  const [count, setCount] = useState(0);
  const [links, setLinks] = useState<string[]>([]);
  const [problem, setProblem] = useState('');
  const latest = useRef({ state, receive });
  useEffect(() => { latest.current = { state, receive }; });

  useEffect(() => {
    if (!on) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const hostId = Math.random().toString(36).slice(2);
    let code = '';

    const connect = async () => {
      try {
        const res = await fetch('/relay/host');
        const info = (await res.json()) as { code: string; urls: string[] };
        if (stopped) return;
        code = info.code;
        setLinks(info.urls.map((u) => `${u}?join=${info.code}`));
        setProblem(info.urls.length ? '' : 'This server is not open to your Wi-Fi. Stop it and run "npm run showcase".');
        await exchange(true);
      } catch {
        if (!stopped) setProblem('Phones need the local server. Start the app with "npm run showcase" and open it on this computer as localhost.');
      }
    };
    const exchange = async (claim = false): Promise<void> => {
      try {
        const res = await post({ code, hostId, claim, ...shareState(latest.current.state) });
        if (stopped) return;
        if (res.status === 409) {
          setOn(false);
          setProblem('Another window took over the phones.');
          return;
        }
        if (res.status === 403) return void (timer = setTimeout(connect, POLL_MS)); // the server restarted
        const { requests, phones } = (await res.json()) as { requests: { id: string; input: unknown }[]; phones: number };
        setCount(phones);
        for (const r of requests) {
          const open = latest.current.state.calls.some((c) => c.callerId === PHONE + r.id && c.status !== 'CLOSED' && c.status !== 'HANDED_OFF');
          const input = open ? null : readRequest(r.id, r.input);
          if (input) latest.current.receive(input);
        }
        setProblem((p) => (p.startsWith('Lost') ? '' : p));
      } catch {
        if (stopped) return;
        setProblem('Lost the local server. Trying again.');
      }
      timer = setTimeout(exchange, POLL_MS);
    };
    void connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      if (code) void post({ code, hostId, leave: true }).catch(() => {});
      setCount(0);
    };
  }, [on]);

  return { on, setOn: (next) => { setProblem(''); setOn(next); }, count, links, problem };
}
