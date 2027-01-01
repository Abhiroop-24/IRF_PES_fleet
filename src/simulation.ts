import { createContext, useContext } from 'react';
import type { PhoneHost } from './phone/host';
import type { Action } from './sim/state';
import type { Account, State } from './types';

type WithoutActor<T> = T extends unknown ? Omit<T, 'actor'> : never;

export type ControlTab = 'Live' | 'Fleet' | 'Scoring' | 'Coverage' | 'Parking' | 'Compare' | 'Phones' | 'Log';

export interface Simulation {
  state: State;
  account: Account | null;
  /** Runs an action on behalf of the signed-in account. */
  act: (action: WithoutActor<Action>) => void;
  /** Runs an action with its actor already named. Used by the guided demo. */
  run: (action: Action) => void;
  signIn: (id: string) => boolean;
  signOut: () => void;
  speed: number;
  setSpeed: (speed: number) => void;
  reset: () => void;
  tab: ControlTab;
  setTab: (tab: ControlTab) => void;
  /** Whether the guided demo is playing. */
  guided: boolean;
  setGuided: (on: boolean) => void;
  phones: PhoneHost;
}

export const SimulationContext = createContext<Simulation | null>(null);

export function useSimulation(): Simulation {
  const value = useContext(SimulationContext);
  if (!value) throw new Error('useSimulation needs a SimulationProvider');
  return value;
}
