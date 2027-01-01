import { useSimulation, type ControlTab } from '../simulation';
import { Compare } from './control/Compare';
import { Coverage } from './control/Coverage';
import { Fleet } from './control/Fleet';
import { Live } from './control/Live';
import { Log } from './control/Log';
import { Parking } from './control/Parking';
import { Phones } from './control/Phones';
import { Scoring } from './control/Scoring';

const TABS: Record<ControlTab, () => React.ReactNode> = { Live, Fleet, Scoring, Coverage, Parking, Compare, Phones, Log };

const GROUPS: [string, ControlTab[]][] = [
  ['Operate', ['Live', 'Fleet', 'Log']],
  ['Plan', ['Coverage', 'Parking', 'Compare', 'Scoring']],
  ['Audience', ['Phones']],
];

export function Control() {
  const { tab, setTab } = useSimulation();
  const Panel = TABS[tab];
  return (
    <>
      <nav aria-label="Control room" className="sticky top-0 z-10 flex shrink-0 overflow-x-auto border-b border-line bg-white px-5">
        {GROUPS.map(([name, tabs], i) => (
          <div key={name} role="group" aria-label={name} className={`flex items-stretch ${i ? 'ml-4 border-l border-line pl-4' : ''}`}>
            <span className="hidden self-center pr-2 text-[14px] text-muted md:inline">{name}</span>
            {tabs.map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                aria-current={t === tab ? 'page' : undefined}
                className={`border-b-[3px] px-3 pb-2 pt-2.5 ${t === tab ? 'border-orange font-semibold' : 'border-transparent hover:bg-wash'}`}
              >
                {t}
              </button>
            ))}
          </div>
        ))}
      </nav>
      <Panel key={tab} />
    </>
  );
}
