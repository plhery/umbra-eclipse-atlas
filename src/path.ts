import { axisAt, inShadow, pathMargin, spanOf, type Eclipse } from './eclipse';
import { bearing, km, turn } from './geo';

export type Step = { when: number; lat: number; lon: number };

/** The line down the middle of the path, one point per half minute. */
export function centreLine(eclipse: Eclipse): Step[] {
  const [from, to] = spanOf(eclipse);
  const out: Step[] = [];
  for (let t = from; t <= to; t += 30e3) {
    const p = axisAt(eclipse, t);
    if (p) out.push(p);
  }
  return out;
}

/** The place so many kilometres away in one direction. */
function walk(lat: number, lon: number, towards: number, far: number) {
  const R = Math.PI / 180;
  const d = far / 6371;
  const la = Math.asin(
    Math.sin(lat * R) * Math.cos(d) + Math.cos(lat * R) * Math.sin(d) * Math.cos(towards * R),
  );
  const lo = Math.atan2(
    Math.sin(towards * R) * Math.sin(d) * Math.cos(lat * R),
    Math.cos(d) - Math.sin(lat * R) * Math.sin(la),
  );
  return { lat: la / R, lon: turn(lon + lo / R) };
}
/** From a place inside the path, how far one way it goes on. */
function edge(
  eclipse: Eclipse,
  from: { lat: number; lon: number },
  towards: number,
  dark = (lat: number, lon: number) => pathMargin(eclipse, lat, lon) > 0,
) {
  let lo = 0;
  let hi = 25;
  const inside = (d: number) => {
    const p = walk(from.lat, from.lon, towards, d);
    return dark(p.lat, p.lon);
  };
  while (hi < 3000 && inside(hi)) [lo, hi] = [hi, hi * 1.7];
  for (let i = 0; i < 14; i++) {
    const d = (lo + hi) / 2;
    if (inside(d)) lo = d;
    else hi = d;
  }
  return walk(from.lat, from.lon, towards, lo);
}

/** The path as a shape: up one side, round the end, down the other. Longitudes run on past 180. */
export function outline(eclipse: Eclipse, line: Step[]): [number, number][] {
  const last = line.length - 1;
  const ahead = line.map((_, i) => bearing(line[Math.max(0, i - 1)], line[Math.min(last, i + 1)]));
  const points = [
    ...line.map((p, i) => edge(eclipse, p, ahead[i] - 90)),
    ...Array.from({ length: 17 }, (_, i) => edge(eclipse, line[last], ahead[last] - 80 + i * 10)),
    ...line.map((p, i) => edge(eclipse, p, ahead[i] + 90)).reverse(),
    ...Array.from({ length: 17 }, (_, i) => edge(eclipse, line[0], ahead[0] + 100 + i * 10)),
  ];
  let lon = points[0].lon;
  const out = points.map((p): [number, number] => {
    lon += turn(p.lon - lon);
    return [lon, Math.max(-85, Math.min(85, p.lat))];
  });
  return [...out, out[0]];
}

/** The Moon's shadow on the ground at one moment. */
export function shadow(eclipse: Eclipse, when: number): [number, number][] | null {
  const middle = axisAt(eclipse, when);
  if (!middle) return null;
  const on = (lat: number, lon: number) => inShadow(eclipse, lat, lon, when);
  const ring = Array.from({ length: 40 }, (_, i): [number, number] => {
    const p = edge(eclipse, middle, i * 9, on);
    return [middle.lon + turn(p.lon - middle.lon), Math.max(-85, Math.min(85, p.lat))];
  });
  return [...ring, ring[0]];
}

/** As far as the map opens around home, in kilometres, where there are good places to go. */
export const NEAR = 5000;
/** What the map shows first: home and the good towns that are not half a world away. */
export function opening(
  eclipse: Eclipse,
  line: Step[],
  home: { lat: number; lon: number },
  towns: { lat: number; lon: number; people: number }[],
  good: { lat: number; lon: number }[],
): [[number, number], [number, number]] {
  const box = (points: { lat: number; lon: number }[], from: { lat: number; lon: number }) => {
    const lons = points.map((p) => from.lon + turn(p.lon - from.lon));
    const lats = points.map((p) => p.lat);
    return [
      [Math.min(...lons), Math.max(-75, Math.min(...lats))],
      [Math.max(...lons), Math.min(78, Math.max(...lats))],
    ] as [[number, number], [number, number]];
  };
  const close = good.filter((g) => km(home.lat, home.lon, g.lat, g.lon) < NEAR);
  if (close.length) return box([home, ...close], home);
  if (good.length)
    return box(
      good.filter((g) => km(good[0].lat, good[0].lon, g.lat, g.lon) < 3500),
      good[0],
    );
  // Nobody suggested any: the dark nearest to home, or, from too far, the biggest town in it.
  const far = line.map((p) => km(home.lat, home.lon, p.lat, p.lon));
  const least = Math.min(...far);
  // Enough of the path to have a choice, not just its nearest point.
  if (least < 4000) return box([home, ...line.filter((_, i) => far[i] < Math.max(600, least * 1.32))], home);
  const inside = towns.filter((t) => pathMargin(eclipse, t.lat, t.lon) > 0);
  const big = inside.reduce((a, b) => (b.people > a.people ? b : a), inside[0]);
  const middle = big ?? line[line.length >> 1];
  return box([middle, ...line.filter((p) => km(middle.lat, middle.lon, p.lat, p.lon) < 1100)], middle);
}

/** Kilometres from a place outside the path to where it starts, and that place. */
export function toTheDark(eclipse: Eclipse, line: Step[], lat: number, lon: number) {
  let near = line[0];
  let least = Infinity;
  for (const p of line) {
    const d = km(lat, lon, p.lat, p.lon);
    if (d < least) [near, least] = [p, d];
  }
  const back = edge(eclipse, near, bearing(near, { lat, lon }));
  return { ...back, far: km(lat, lon, back.lat, back.lon) };
}
