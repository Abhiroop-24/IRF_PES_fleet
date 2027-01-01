import { expect, it } from 'vitest';
import { PLACES } from '../data/places';
import { DEFAULT_SETTINGS, initialState } from '../data/seed';
import { nearestNode, nextTurn, planRoutes, routeLine, trafficLines } from './network';

const home = initialState(1e12, false).vehicles[0].node;
const routes = PLACES.map((p) => planRoutes(home, nearestNode(p), 'RUSH', DEFAULT_SETTINGS).A).filter((r) => r.edges.length);

it('counts down to each turn and ends with the arrival', () => {
  let turns = 0;
  for (const r of routes) {
    let before = nextTurn(r, 0);
    for (let min = 0; min < r.min; min += 0.05) {
      const t = nextTurn(r, min);
      expect(t.metres).toBeLessThanOrEqual(r.km * 1000 + 1);
      if (t.side !== before.side || t.road !== before.road) turns++;
      before = t;
    }
    expect(nextTurn(r, r.min).side).toBe('arrive');
  }
  expect(turns).toBeGreaterThan(routes.length);
});

it('covers the whole route with traffic colours', () => {
  const levels = new Set<number>();
  for (const r of routes) {
    const parts = trafficLines(r);
    parts.forEach((p) => levels.add(p.level));
    expect(parts[0].points[0]).toEqual(routeLine(r)[0]);
    expect(parts.at(-1)!.points.at(-1)).toEqual(routeLine(r).at(-1));
  }
  expect([...levels].sort()).toEqual([0, 1, 2]);
});
