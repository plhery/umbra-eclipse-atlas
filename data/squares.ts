import { along, PAST } from '../server/copy.ts';
import { type Coming, pathMargin } from '../src/eclipse.ts';
import { placeOf } from '../src/tiles.ts';

/** Every square of one zoom that touches the path of an eclipse, or comes within so many kilometres of it. */
export function squares(eclipse: Coming, zoom: number, km = PAST) {
  let now: [number, number][] = [];
  for (let x = 0; x < 64; x++) for (let y = 0; y < 64; y++) now.push([x, y]);
  for (let z = 6; ; z++) {
    now = now.filter(([x, y]) => {
      if (z === zoom) return along(eclipse, z, x, y, km);
      const { lat, lon } = placeOf(x + 0.5, y + 0.5, z);
      const half = ((40075 / 2 ** z) * 0.8 + km) * (z < 9 ? 1.6 : 1.05);
      return pathMargin(eclipse, lat, lon) > -half / 6371;
    });
    if (z === zoom) return now;
    now = now.flatMap(([x, y]): [number, number][] =>
      [0, 1, 2, 3].map((k) => [2 * x + (k & 1), 2 * y + (k >> 1)]),
    );
  }
}
