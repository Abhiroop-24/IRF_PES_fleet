import qrcode from 'qrcode-generator';
import { useMemo, useState } from 'react';
import { TriageTag } from '../../components/call';
import { CALL_STATUS, clock } from '../../format';
import { PHONE } from '../../phone/protocol';
import { useSimulation } from '../../simulation';

function Qr({ text }: { text: string }) {
  const { path, size } = useMemo(() => {
    const code = qrcode(0, 'M');
    code.addData(text);
    code.make();
    const n = code.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    return { path: d, size: n + 8 };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[340px]" role="img" aria-label="QR code for the phone page" shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

export function Phones() {
  const { state, phones, setTab } = useSimulation();
  const [picked, setPicked] = useState(0);
  const link = phones.links[picked] ?? phones.links[0];
  const calls = state.calls.filter((c) => c.callerId.startsWith(PHONE));
  return (
    <div className="grid content-start gap-10 px-5 py-5 lg:grid-cols-[360px_minmax(0,1fr)]">
      <section>
        <h2>Let the audience call an ambulance</h2>
        <p className="mt-1 text-muted">
          Phones on the same Wi-Fi as this laptop can open the caller screen. Their requests appear in Live.
        </p>
        <button className={`btn mt-3 ${phones.on ? '' : 'btn-main'}`} onClick={() => phones.setOn(!phones.on)}>
          {phones.on ? 'Stop accepting phones' : 'Accept phones'}
        </button>
        {phones.problem && <p role="alert" className="note mt-3">{phones.problem}</p>}
        {phones.on && link && (
          <div className="mt-4">
            <Qr text={link} />
            <p className="break-all">{link}</p>
            {phones.links.length > 1 && (
              <label className="mt-3 block">
                If phones cannot open it, try another network address. 192.168.137.1 is this laptop’s own hotspot.
                <select className="input mt-1" value={picked} onChange={(e) => setPicked(Number(e.target.value))}>
                  {phones.links.map((l, i) => <option key={l} value={i}>{new URL(l).host}</option>)}
                </select>
              </label>
            )}
          </div>
        )}
      </section>

      <section>
        <h2>Requests from phones {phones.on && <span className="font-normal text-muted">{phones.count} connected</span>}</h2>
        {calls.length ? (
          <table className="table mt-1">
            <thead><tr><th>Call</th><th>Time</th><th>Patient</th><th>What happened</th><th>Place</th><th>Priority</th><th>Status</th></tr></thead>
            <tbody>
              {calls.map((c) => (
                <tr key={c.id}>
                  <td><button className="link font-semibold" onClick={() => setTab('Live')}>{c.id}</button></td>
                  <td>{clock(c.times.t0)}</td>
                  <td>{c.patient.name}</td>
                  <td className="break-words">{c.complaint}</td>
                  <td>{c.place}</td>
                  <td><TriageTag triage={c.triage} /></td>
                  <td>{CALL_STATUS[c.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="mt-1 text-muted">None yet.</p>}
      </section>
    </div>
  );
}
