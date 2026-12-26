// Makes src/data/world.json, the map as it looks from far away: node data/world.ts
import { writeFileSync } from 'node:fs';

const FROM = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_';
type P = [number, number];
type Feature = {
  properties: Record<string, string | number>;
  geometry: { type: string; coordinates: never };
};
const read = async (name: string) =>
  ((await (await fetch(`${FROM}${name}.geojson`)).json()) as { features: Feature[] }).features;

/** Points that would move the line by less than a pixel at zoom 6 are left out. */
const FINE = 0.016;
function thin(line: P[]): P[] {
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const todo = [[0, line.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop()!;
    const [[ax, ay], [bx, by]] = [line[a], line[b]];
    const long = Math.hypot(bx - ax, by - ay);
    let [far, at] = [FINE, 0];
    for (let i = a + 1; i < b; i++) {
      const [x, y] = line[i];
      const off = long
        ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / long
        : Math.hypot(x - ax, y - ay);
      if (off > far) [far, at] = [off, i];
    }
    if (at) {
      keep[at] = 1;
      todo.push([a, at], [at, b]);
    }
  }
  return line.filter((_, i) => keep[i]).map(([x, y]) => [+x.toFixed(2), +y.toFixed(2)]);
}
const size = (ring: P[]) =>
  Math.abs(
    ring.reduce(
      (n, [x, y], i) => n + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y,
      0,
    ),
  ) / 2;
const parts = (f: Feature) =>
  (/^Multi/.test(f.geometry.type) ? f.geometry.coordinates : [f.geometry.coordinates]) as never[];
const areas = (all: Feature[], least: number) =>
  all
    .flatMap((f) => parts(f) as unknown as P[][][])
    .filter(([outer]) => size(outer as never) > least)
    .map((rings) => (rings as unknown as P[][]).filter((r, i) => !i || size(r) > least).map(thin))
    .filter(([outer]) => outer.length > 3);

const [land, lakes, borders, countries] = await Promise.all(
  ['land', 'lakes', 'admin_0_boundary_lines_land', 'admin_0_countries'].map(read),
);
const say = new Intl.DisplayNames('en', { type: 'region', style: 'short' });
const name = (code: string) => ({ CD: 'DR Congo', CG: 'Congo' })[code] ?? say.of(code);
const feature = (kind: string, type: string, coordinates: unknown, more = {}) => ({
  type: 'Feature',
  properties: { kind, ...more },
  geometry: { type, coordinates },
});
const SMALL = ['IO', 'JE', 'GG', 'IM', 'AX', 'AW', 'CW', 'SX', 'SM', 'VA', 'MC', 'LI', 'AD'];
const named = countries.filter(
  ({ properties: p }) =>
    (!/Dependency|Indeterminate/.test(`${p.TYPE}`) || p.ISO_A2_EH === 'PS') &&
    !SMALL.includes(`${p.ISO_A2_EH}`),
);
const world = {
  type: 'FeatureCollection',
  features: [
    feature('land', 'MultiPolygon', areas(land, 0.008)),
    feature('lake', 'MultiPolygon', areas(lakes, 0.15)),
    feature(
      'border',
      'MultiLineString',
      borders.flatMap((f) => (parts(f) as unknown as P[][]).map(thin)),
    ),
    ...named
      .filter(({ properties: p }) => /^[A-Z]{2}$/.test(`${p.ISO_A2_EH}`))
      .map(({ properties: p }) =>
        feature('country', 'Point', [+(+p.LABEL_X).toFixed(1), +(+p.LABEL_Y).toFixed(1)], {
          name: name(`${p.ISO_A2_EH}`),
          code: p.ISO_A2_EH,
          // The big ones first where names would run into each other.
          rank: +p.LABELRANK,
        }),
      ),
  ],
};
writeFileSync(new URL('../src/data/world.json', import.meta.url), JSON.stringify(world));
