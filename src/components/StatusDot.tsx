import type { Vehicle } from '../types';

/** Same colours and shapes as the map: hollow is free, filled is busy or out. */
export function StatusDot({ vehicle: v }: { vehicle: Vehicle }) {
  const down = v.status === 'BREAKDOWN' || v.status === 'MAINTENANCE';
  const colour = down ? 'var(--color-red)' : v.callId ? 'var(--color-navy)' : 'var(--color-green)';
  return <span aria-hidden className="size-3 shrink-0 rounded-full border-[3px]" style={{ borderColor: colour, background: down || v.callId ? colour : 'white' }} />;
}
