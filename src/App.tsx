import { Shell } from './components/Shell';
import { Caller } from './pages/Caller';
import { Control } from './pages/Control';
import { Driver } from './pages/Driver';
import { EmergencyDept } from './pages/EmergencyDept';
import { Paramedic } from './pages/Paramedic';
import { Partner } from './pages/Partner';
import { SignIn } from './pages/SignIn';
import { useSimulation } from './simulation';
import type { Role } from './types';

const PAGES: Record<Role, () => React.ReactNode> = {
  ADMIN: Control,
  CALLER: Caller,
  DRIVER: Driver,
  PARAMEDIC: Paramedic,
  EMERGENCY_DEPT: EmergencyDept,
  PARTNER: Partner,
};

export function App() {
  const { account } = useSimulation();
  if (!account) return <SignIn />;
  const Page = PAGES[account.role];
  return (
    <Shell>
      <Page key={account.id} />
    </Shell>
  );
}
