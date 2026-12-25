// The shape to cut out of a map for one eclipse, as GeoJSON: every square about 20 km wide that touches its path.
// Squares, because a line round the path misses the odd corner where it ends, out at sea.
// node --import ./data/ts.mjs data/region.ts 2027-08-02 > region.json
import { PAST } from '../server/copy.ts';
import { ECLIPSES } from '../src/eclipse.ts';
import { placeOf } from '../src/tiles.ts';
import { squares } from './squares.ts';

const Z = 11;
const eclipse = ECLIPSES.find((e) => e.date === process.argv[2])!;
const rows = new Map<number, number[]>();
for (const [x, y] of squares(eclipse, Z, PAST + 3)) rows.set(y, [...(rows.get(y) ?? []), x]);
const shapes: number[][][][] = [];
/** A hair inside the squares, not to take the neighbours too. */
const IN = 0.001;
for (const [y, all] of rows) {
  all.sort((a, b) => a - b);
  for (let i = 0, from = all[0]; i < all.length; i++) {
    if (all[i + 1] === all[i] + 1) continue;
    const a = placeOf(from + IN, y + IN, Z);
    const b = placeOf(all[i] + 1 - IN, y + 1 - IN, Z);
    shapes.push([
      [
        [a.lon, a.lat],
        [a.lon, b.lat],
        [b.lon, b.lat],
        [b.lon, a.lat],
        [a.lon, a.lat],
      ],
    ]);
    from = all[i + 1];
  }
}
console.log(JSON.stringify({ type: 'MultiPolygon', coordinates: shapes }));
