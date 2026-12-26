import { again } from './again';
import { turn } from './geo';

type Packed = {
  /** Quarter-degree squares the shadow touches: row, first column, how many. */
  runs: number[];
  clear: string;
  /** Towns people already travel to: which, how good they are, 0 to 1, and how many places to sleep there. */
  picks: [id: number, score: number, rooms?: number][];
};
export type Skies = {
  /** Days out of 20 with a clear sky at that hour, in the last 20 years. */
  clear(lat: number, lon: number): number | null;
  picks: Packed['picks'];
};
const FILES = import.meta.glob<{ default: Packed }>('./data/20*.json');

/** The weather along one path, and the towns worth the trip. */
export async function loadSkies(date: string): Promise<Skies> {
  const { runs, clear, picks } = (await again(FILES[`./data/${date}.json`])).default;
  const odds = Uint8Array.from(atob(clear), (c) => c.charCodeAt(0));
  const rows = new Map<number, { from: number; count: number; at: number }[]>();
  for (let i = 0, at = 0; i < runs.length; i += 3) {
    const [row, from, count] = runs.slice(i, i + 3);
    rows.set(row, [...(rows.get(row) ?? []), { from, count, at }]);
    at += count;
  }
  const odd = (lat: number, lon: number) => {
    const column = Math.round((turn(lon) + 180) * 4) % 1440;
    const run = rows
      .get(Math.round((90 - lat) * 4))
      ?.find((r) => column >= r.from && column < r.from + r.count);
    return run ? Math.round(odds[run.at + column - run.from] / 5) : null;
  };
  return { clear: odd, picks };
}
