/**
 * Beaches with little sand left when the Sun goes: src/data/tides/<date>.json, squares of 0.002° along them.
 *
 *   node --import ./data/ts.mjs data/tides.ts > when.json    the hour, for every eighth of a degree of our paths
 *   data/tides.py                                           then says where the sea is in at that hour: high.json
 *   node --import ./data/ts.mjs data/tides.ts high.json      looks up the beaches there, on OpenStreetMap
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ECLIPSES, localEclipse, pathMargin } from '../src/eclipse.ts';
import { mapped } from '../src/mapped.ts';
import { overpass } from './overpass.ts';

type Point = { lat: number; lon: number };
type Beach = Partial<Point> & { geometry?: Point[]; members?: { geometry?: Point[] }[] };
const high: Record<string, [number, number][]> | null = process.argv[2]
  ? JSON.parse(readFileSync(process.argv[2], 'utf8'))
  : null;

if (!high) {
  const when = ECLIPSES.filter(mapped).map((e) => {
    const cells: number[][] = [];
    for (let row = -90 * 8; row <= 90 * 8; row++)
      for (let column = -180 * 8; column < 180 * 8; column++)
        if (pathMargin(e, row / 8, column / 8) > 0)
          cells.push([row, column, Math.round(localEclipse(e, row / 8, column / 8).max / 1000)]);
    return { date: e.date, cells };
  });
  console.log(JSON.stringify(when));
}

for (const [date, cells] of Object.entries(high ?? {})) {
  if (!cells.length) continue;
  const [lats, lons] = [cells.map(([y]) => y / 8), cells.map(([, x]) => x / 8)];
  const box = [Math.min(...lats), Math.min(...lons), Math.max(...lats), Math.max(...lons)].join();
  const found = await overpass<Beach>(`nwr[natural=beach](${box});out geom;`, (all) => all.length > 0);
  const known = new Set(cells.map(String));
  const squares = new Map<number, Set<number>>();
  const mark = ({ lat, lon }: Point) => {
    if (!known.has([Math.round(lat * 8), Math.round(lon * 8)].join())) return;
    const row = Math.round(lat * 500);
    squares.set(row, (squares.get(row) ?? new Set()).add(Math.round(lon * 500)));
  };
  for (const { lat, lon, geometry, members } of found) {
    if (lat !== undefined && lon !== undefined) mark({ lat, lon });
    for (const line of [geometry, ...(members ?? []).map((m) => m.geometry)])
      line?.forEach((a, i) => {
        const b = line[i + 1] ?? a;
        const n = Math.ceil(Math.max(Math.abs(b.lat - a.lat), Math.abs(b.lon - a.lon)) * 1000) || 1;
        for (let k = 0; k < n; k++)
          mark({ lat: a.lat + ((b.lat - a.lat) * k) / n, lon: a.lon + ((b.lon - a.lon) * k) / n });
      });
  }
  const rows = [...squares].sort(([a], [b]) => a - b);
  // Each row, then its columns, every one counted from the one before.
  const packed = rows.map(([row, all]) => {
    const sorted = [...all].sort((a, b) => a - b);
    return [row, ...sorted.map((c, i) => c - (sorted[i - 1] ?? 0))];
  });
  mkdirSync('src/data/tides', { recursive: true });
  writeFileSync(`src/data/tides/${date}.json`, JSON.stringify(packed));
  console.log(
    date,
    found.length,
    'beaches,',
    rows.reduce((n, [, all]) => n + all.size, 0),
    'squares',
  );
}
