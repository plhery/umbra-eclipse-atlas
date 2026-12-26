// One square of the world, 512 cells a side at map zoom 17: what stands there and how high.
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { Atlas, type Packed } from '../src/places.ts';
import { inSpain, packTree, packWall, photographed, SIDE, USE, ZOOM } from '../src/tiles.ts';
import { base, buildings, features, greenery, keep, remember, roads, seen, trees } from './sources.ts';

const RAD = Math.PI / 180;
// No picture is ever made twice: nothing to keep for the next time.
sharp.cache(false);

/** How a building's height is known, best first. */
const KNOWN = { told: 0, google: 1, small: 2, guess: 3 };
const STOREY = 3.1;

/** Kinds of building that are never tall. */
const SMALL = new Set(
  'house detached semidetached_house semi terrace bungalow cabin farm static_caravan garage garages shed carport hut kiosk toilets greenhouse barn stable sty cowshed farm_auxiliary boathouse houseboat'.split(
    ' ',
  ),
);
/** Where every building has been drawn, from a land register or from the air. Elsewhere whole streets are missing. */
const DRAWN = new Set(
  'AD AL AT AU BA BE BG BY CA CH CY CZ DE DK EE ES FI FO FR GB GI GR HR HU IE IM IS IT JE JP LI LT LU LV MC MD ME MK MT NL NO NZ PL PR PT RO RS SE SI SK SM US VA XK'.split(
    ' ',
  ),
);
/** Open ground that says so on the map. */
const OPEN =
  /^(park|pitch|playground|golf|recreation|cemetery|agriculture|horticulture|beach|sand|grass|protected|campground|garden|stadium|track|dog_park|recreation_ground|parking|plaza|pedestrian)/;
/** Open ground nobody should be sent to: graves, soldiers, schools, pits, buses and planes. */
const CLOSED =
  /^(cemetery|grave_yard|military|barracks|base|naval_base|airfield|danger_area|range|training_area|bunker|trench|prison|school|schoolyard|kindergarten|landfill|quarry|construction|railway|works|salt_pond|aquaculture|traffic_island|bus_station)$/;
const atlas = new Atlas(
  JSON.parse(readFileSync(new URL('../src/data/places.json', import.meta.url), 'utf8')) as Packed,
);

/** Ways too narrow for cars, but open ground all the same. */
const PATHS = new Set('pedestrian footway path steps cycleway track'.split(' '));
/** Whether all of it runs under the ground. Flags for a part of it say between where and where. */
const buried = (flags: unknown) =>
  ((typeof flags === 'string' ? JSON.parse(flags) : []) as { values?: string[]; between?: unknown }[]).some(
    (f) => f.values?.includes('is_tunnel') && !f.between,
  );
/** Room for trains to pass, and for nobody else. */
const RAILS = 10;
/** Roads wide enough for cars, in metres. */
const WIDTH: Record<string, number> = {
  motorway: 14,
  trunk: 11,
  primary: 9,
  secondary: 8,
  tertiary: 7,
  residential: 5,
  unclassified: 5,
  living_street: 4,
  service: 4,
};

/** How much further cars may be: nobody says how many lanes a big road has, and its middle strip is no place to stand. */
const VERGE: Record<string, number> = { motorway: 9, trunk: 8, primary: 5, secondary: 2 };

const north = (y: number, z: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / RAD;
const west = (x: number, z: number) => (x / 2 ** z) * 360 - 180;

type Ring = { x: number; y: number }[];
/** Every cell whose middle is inside the rings. */
function inside(rings: Ring[], use: (k: number, i: number, j: number) => void) {
  let [top, bottom] = [Infinity, -Infinity];
  for (const r of rings)
    for (const p of r) {
      top = Math.min(top, p.y);
      bottom = Math.max(bottom, p.y);
    }
  const cuts: number[] = [];
  for (let j = Math.max(0, Math.ceil(top - 0.5)); j < Math.min(SIDE, bottom - 0.5); j++) {
    cuts.length = 0;
    const y = j + 0.5;
    for (const r of rings)
      for (let n = 0; n < r.length - 1; n++) {
        const [a, b] = [r[n], r[n + 1]];
        if (a.y <= y !== b.y <= y) cuts.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
      }
    cuts.sort((a, b) => a - b);
    for (let n = 0; n + 1 < cuts.length; n += 2)
      for (let i = Math.max(0, Math.ceil(cuts[n] - 0.5)); i < Math.min(SIDE, cuts[n + 1] - 0.5); i++)
        use(j * SIDE + i, i, j);
  }
}
/** Which way the walls run, 0 to 90 degrees: the way most of their length does. */
function run(ring: Ring) {
  let [re, im] = [0, 0];
  for (let n = 0; n < ring.length - 1; n++) {
    const [dx, dy] = [ring[n + 1].x - ring[n].x, ring[n + 1].y - ring[n].y];
    const a = 4 * Math.atan2(dy, dx);
    const w = Math.hypot(dx, dy) ** 2;
    re += w * Math.cos(a);
    im += w * Math.sin(a);
  }
  return (Math.atan2(im, re) / 4 / (Math.PI / 2) + 1) % 1;
}

/** Drops everything thinner than twice `r` cells: the blurred rims around buildings already there. */
function open(grid: Float32Array, r: number) {
  const out = new Uint8Array(grid.length);
  for (let k = 0; k < out.length; k++) if (grid[k] > 0) out[k] = 1;
  if (!out.includes(1)) return out;
  /** Whatever has a cell of `what` within `r` becomes it, along the rows and then down the columns. */
  const spread = (from: Uint8Array, what: 0 | 1) => {
    let a = from;
    for (const [step, line] of [
      [1, SIDE],
      [SIDE, 1],
    ]) {
      const b = new Uint8Array(a.length);
      for (let n = 0; n < SIDE; n++) {
        const at = n * line;
        let near = 0;
        for (let i = 0; i < r; i++) if (a[at + i * step] === what) near++;
        for (let i = 0; i < SIDE; i++) {
          if (i + r < SIDE && a[at + (i + r) * step] === what) near++;
          if (i > r && a[at + (i - r - 1) * step] === what) near--;
          b[at + i * step] = near ? what : 1 - what;
        }
      }
      a = b;
    }
    return a;
  };
  const some = spread(spread(out, 0), 1);
  for (let k = 0; k < out.length; k++) out[k] = some[k] && grid[k] ? 1 : 0;
  return out;
}
/** Cells that touch, together, and which way their edges run. */
function groups(grid: Uint8Array) {
  const out: { cells: number[]; run: number }[] = [];
  const seen = new Uint8Array(grid.length);
  for (let k0 = 0; k0 < grid.length; k0++) {
    if (seen[k0] || !grid[k0]) continue;
    const cells = [k0];
    let [re, im] = [0, 0];
    seen[k0] = 1;
    for (let n = 0; n < cells.length; n++) {
      const k = cells[n];
      const i = k % SIDE;
      const at = (d: number) => grid[k + d] ?? 0;
      if (i > 2 && i < SIDE - 3) {
        const gx = at(3) - at(-3) + at(2) - at(-2) + at(1) - at(-1);
        const gy = at(3 * SIDE) - at(-3 * SIDE) + at(2 * SIDE) - at(-2 * SIDE) + at(SIDE) - at(-SIDE);
        const a = 4 * Math.atan2(gy, gx);
        const w = Math.hypot(gx, gy);
        re += w * Math.cos(a);
        im += w * Math.sin(a);
      }
      for (const m of [i ? k - 1 : -1, i < SIDE - 1 ? k + 1 : -1, k - SIDE, k + SIDE])
        if (m >= 0 && grid[m] && !seen[m]) {
          seen[m] = 1;
          cells.push(m);
        }
    }
    out.push({ cells, run: Math.floor(((Math.atan2(im, re) / 4 / (Math.PI / 2) + 1) % 1) * 63.99) });
  }
  return out;
}

/** Heights of trees anywhere, by square metre at zoom 17. */
async function treesAround(x0: number, y0: number, w: number, h: number) {
  const out = new Uint8Array(w * h);
  const jobs = [];
  for (let by = y0 >> 9; by <= (y0 + h - 1) >> 9; by++)
    for (let bx = x0 >> 9; bx <= (x0 + w - 1) >> 9; bx++)
      jobs.push(
        trees(`${bx}/${by}`).then((b) => {
          for (let j = Math.max(y0, by << 9); j < Math.min(y0 + h, (by + 1) << 9); j++)
            for (let i = Math.max(x0, bx << 9); i < Math.min(x0 + w, (bx + 1) << 9); i++)
              out[(j - y0) * w + i - x0] = b[((j & 511) << 9) | (i & 511)];
        }),
      );
  await Promise.all(jobs);
  return out;
}

/** What is green on the photo, by metre or so, four squares wide and high. */
const greens = keep(
  'greens',
  async (key) => {
    const [x, y] = key.split('/').map(Number);
    return greenery(x * 4, y * 4, inSpain(north(y + 0.5, 15), west(x + 0.5, 15)));
  },
  (g) => g.byteLength,
);

/**
 * The tree map and the photo were not taken from the same spot in space: trees can be metres off.
 * Slides one over the other until the trees sit on what is green.
 */
const slip = remember(200, async (key) => {
  const [x, y] = key.split('/').map(Number);
  const [lat, lon] = [north(y + 0.5, 15), west(x + 0.5, 15)];
  // No photo to line them up with.
  if (!photographed(lat, lon)) return { dx: 0, dy: 0, score: 0, still: 0 };
  const [green, tree] = await Promise.all([greens(key), treesAround(x * 1024, y * 1024, 1024, 1024)]);
  const half = (get: (k: number) => number) => {
    const out = new Float32Array(512 * 512);
    let sum = 0;
    for (let j = 0; j < 512; j++)
      for (let i = 0; i < 512; i++) {
        const k = j * 2048 + i * 2;
        sum += out[j * 512 + i] = get(k) + get(k + 1) + get(k + 1024) + get(k + 1025);
      }
    return out.map((v) => v - sum / out.length);
  };
  const g = half((k) => green[k]);
  const t = half((k) => Math.min(6, tree[k]));
  const R = 8;
  const match = (dx: number, dy: number) => {
    let [gt, gg, tt] = [0, 0, 0];
    for (let j = R; j < 512 - R; j++)
      for (let i = R; i < 512 - R; i++) {
        const a = t[(j - dy) * 512 + i - dx];
        const b = g[j * 512 + i];
        gt += a * b;
        gg += b * b;
        tt += a * a;
      }
    return gt / Math.sqrt(gg * tt || 1);
  };
  const still = match(0, 0);
  let best = { dx: 0, dy: 0, score: still };
  const all = new Map<string, number>();
  for (let dy = -R; dy <= R; dy++)
    for (let dx = -R; dx <= R; dx++) {
      const score = match(dx, dy);
      all.set(`${dx},${dy}`, score);
      if (score > best.score) best = { dx, dy, score };
    }
  if (best.score < 0.25 || best.score - still < 0.03) return { dx: 0, dy: 0, score: still, still };
  // In between the steps of two: where the top of the hill would be.
  const top = (a: number, b: number, c: number) => (a + c - 2 * b < 0 ? (a - c) / (2 * (a + c - 2 * b)) : 0);
  const at = (dx: number, dy: number) => all.get(`${dx},${dy}`) ?? best.score - 0.01;
  const { dx, dy, score } = best;
  return {
    dx: 2 * (dx + top(at(dx - 1, dy), score, at(dx + 1, dy))),
    dy: 2 * (dy + top(at(dx, dy - 1), score, at(dx, dy + 1))),
    score,
    still,
  };
});

/** Metres: tall enough to doubt the view from right behind it, not enough to rule it out. */
const SAPLING = 3.2;

export type Report = {
  slip: unknown;
  buildings: number;
  known: number[];
  compared: number[][];
  added: number;
  blind: number;
};

/**
 * Red: trees, green: buildings, in fifths of a metre. Blue: on a building, which way its walls run and how
 * well its height is known; elsewhere what is on the ground, one of USE in tiles.ts.
 * `whole` is false when somebody did not answer: good enough to show, not to keep.
 */
export async function makeTile(x: number, y: number, report?: Report) {
  const lat = north(y + 0.5, ZOOM);
  const cell = (40075016.686 * Math.cos(lat * RAD)) / (2 ** ZOOM * SIDE);
  const [tx, ty] = [x >> 3, y >> 3];
  // Tiles of buildings and roads are 8 squares wide and count in our cells; the one with water counts in twos.
  const [ox, oy] = [(x & 7) * SIDE, (y & 7) * SIDE];
  const near = (v: { x: number; y: number }) => ({ x: v.x - ox, y: v.y - oy });
  const wide = (v: { x: number; y: number }) => ({
    x: v.x * 2 - (x & 15) * SIDE,
    y: v.y * 2 - (y & 15) * SIDE,
  });
  const place = (p: { x: number; y: number }) => ({
    lat: north(y + p.y / SIDE, ZOOM),
    lon: west(x + p.x / SIDE, ZOOM),
  });
  let whole = true;
  const missed =
    <T>(without: T) =>
    () => ((whole = false), without);
  const M = 20;
  const [house, road, ground, off, google, wood] = await Promise.all([
    buildings(`14/${tx}/${ty}`),
    roads(`14/${tx}/${ty}`),
    base(`13/${x >> 4}/${y >> 4}`),
    slip(`${x >> 2}/${y >> 2}`).catch(missed({ dx: 0, dy: 0, score: 0, still: 0 })),
    seen(SIDE, place({ x: 0, y: 0 }), place({ x: SIDE, y: 0 }), place({ x: 0, y: SIDE })).catch(missed(null)),
    treesAround(x * 256 - M, y * 256 - M, 256 + 2 * M, 256 + 2 * M),
  ]);

  // Water and roads.
  const use = new Uint8Array(SIDE * SIDE);
  /** Streets, paths, and the few metres along them: nobody built there. */
  const along = new Uint8Array(SIDE * SIDE);
  /** Beside a big road, and ground that is closed to people or not for them. */
  const verge = new Uint8Array(SIDE * SIDE);
  const slow = new Float32Array(SIDE * SIDE).fill(1);
  for (const f of features(road, 'segment')) {
    const p = f.properties;
    const path = p.subtype === 'road' && PATHS.has(String(p.class));
    const w =
      p.subtype === 'rail' ? RAILS : p.subtype === 'road' ? (WIDTH[String(p.class)] ?? (path ? 2 : 0)) : 0;
    if (!w || buried(p.subtype === 'rail' ? p.rail_flags : p.road_flags)) continue;
    const fast = p.class === 'motorway' || p.class === 'trunk';
    const half = w / 2 / cell;
    const beside = half + (path ? 0 : (VERGE[String(p.class)] ?? 0) / cell);
    const r = Math.max(beside, half + 3 / cell);
    for (const line of f.loadGeometry())
      for (let n = 0; n < line.length - 1; n++) {
        const [a, b] = [near(line[n]), near(line[n + 1])];
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const long = dx * dx + dy * dy || 1;
        const from = Math.max(0, Math.floor(Math.min(a.y, b.y) - r));
        const to = Math.min(SIDE - 1, Math.ceil(Math.max(a.y, b.y) + r));
        const left = Math.max(0, Math.floor(Math.min(a.x, b.x) - r));
        const right = Math.min(SIDE - 1, Math.ceil(Math.max(a.x, b.x) + r));
        for (let j = from; j <= to; j++)
          for (let i = left; i <= right; i++) {
            const t = Math.max(0, Math.min(1, ((i + 0.5 - a.x) * dx + (j + 0.5 - a.y) * dy) / long));
            const off = Math.hypot(i + 0.5 - a.x - t * dx, j + 0.5 - a.y - t * dy);
            if (off <= half + 3 / cell) along[j * SIDE + i] = 1;
            if (off <= beside) {
              verge[j * SIDE + i] = 1;
              if (fast) slow[j * SIDE + i] = 0;
            }
            if (off <= half && !path) use[j * SIDE + i] = 1;
          }
      }
  }
  // Nor does anybody walk to the ground between two fast roads.
  if (slow.includes(0)) open(slow, Math.round(12 / cell)).forEach((v, k) => v || (verge[k] = 1));
  for (const f of features(ground, 'water'))
    if (f.type === 3)
      inside(
        f.loadGeometry().map((r) => r.map(wide)),
        (k) => (use[k] = 2),
      );
  for (const layer of ['land_use', 'infrastructure'])
    for (const f of features(ground, layer))
      if (f.type === 3 && (CLOSED.test(String(f.properties.class)) || f.properties.subtype === 'airport'))
        inside(
          f.loadGeometry().map((r) => r.map(wide)),
          (k) => (verge[k] = 1),
        );

  const drawn = DRAWN.has(atlas.nearest(lat, west(x + 0.5, ZOOM)).place.country);

  // Buildings. Those that say how tall they are, or how many floors they have, are believed.
  type House = {
    rings: Ring[];
    tall: number;
    how: number;
    told: number;
    small: boolean;
    lat: number;
    lon: number;
    cells: number[];
  };
  const houses: House[] = [];
  for (const f of [...features(house, 'building'), ...features(house, 'building_part')]) {
    if (f.type !== 3 || f.properties.is_underground) continue;
    const box = f.bbox();
    if (box[2] < ox || box[0] > ox + SIDE || box[3] < oy || box[1] > oy + SIDE) continue;
    const p = f.properties;
    const told = Number(p.height) || (Number(p.num_floors) ? Number(p.num_floors) * STOREY + 1 : 0);
    const mid = place(near({ x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2 }));
    houses.push({
      rings: f.loadGeometry().map((r) => r.map(near)),
      tall: told,
      how: KNOWN.told,
      told,
      small: SMALL.has(String(p.class)),
      ...mid,
      cells: [],
    });
  }
  for (const h of houses) inside(h.rings, (k) => h.cells.push(k));
  for (const h of houses) {
    if (!h.cells.length || (h.tall && !report)) continue;
    const mine = google ? h.cells.filter((k) => google.there[k] > 0.2).map((k) => google.height[k]) : [];
    if (mine.length > h.cells.length * 0.3) {
      const v = mine.sort((a, b) => a - b)[Math.floor(mine.length * 0.6)];
      if (h.told) report?.compared.push([h.told, v]);
      else [h.tall, h.how] = [Math.max(2.5, v), KNOWN.google];
    }
    if (h.tall) continue;
    // Unknown: a house, or something that could be a block of flats.
    const ground = h.cells.length * cell * cell;
    const small = drawn ? h.small || ground < 220 : ground < 25;
    [h.tall, h.how] = small ? [ground < 40 ? 3 : 5.5, KNOWN.small] : [2 * STOREY + 1, KNOWN.guess];
  }
  const out = new Uint8Array(SIDE * SIDE * 3);
  for (let k = 0; k < use.length; k++) out[k * 3 + 2] = use[k];
  for (const h of houses) {
    const blue = Math.floor(run(h.rings[0]) * 63.99) * 4 + h.how;
    const green = packWall(h.tall);
    for (const k of h.cells)
      if (green > out[k * 3 + 1]) {
        out[k * 3 + 1] = green;
        out[k * 3 + 2] = blue;
      }
  }

  // Whole blocks are missing from the maps of some towns. Where nobody drew a building but one was seen, put it.
  const extra = new Float32Array(SIDE * SIDE);
  if (google) google.there.forEach((v, k) => v > 0.45 && (extra[k] = Math.max(2.5, google.height[k])));
  for (let k = 0; k < extra.length; k++) if (out[k * 3 + 1]) extra[k] = 0;
  const kept = open(extra, Math.round(2.2 / cell));
  let added = 0;
  for (const group of groups(kept)) {
    const blue = group.run * 4 + KNOWN.google;
    added += group.cells.length;
    for (const k of group.cells) {
      out[k * 3 + 1] = packWall(extra[k]);
      out[k * 3 + 2] = blue;
    }
  }

  // Satellites say town, no map shows a building, and nobody has drawn or counted them all: say so rather than
  // promise a view. Streets, parks and beaches are what they are, and so is the ground right next to a wall.
  let blind = 0;
  if (!google && !drawn) {
    const doubt = new Uint8Array(SIDE * SIDE);
    const paint = (layer: string, when: (p: Record<string, unknown>) => boolean, value: number) => {
      for (const f of features(ground, layer))
        if (f.type === 3 && when(f.properties))
          inside(
            f.loadGeometry().map((r) => r.map(wide)),
            (k) => (doubt[k] = value),
          );
    };
    paint('land_cover', (p) => p.subtype === 'urban', 1);
    paint('land_use', (p) => OPEN.test(String(p.class)) || OPEN.test(String(p.subtype)), 0);
    paint('land', (p) => OPEN.test(String(p.class)) || OPEN.test(String(p.subtype)), 0);
    const near = Math.round(6 / cell);
    const taken = new Uint8Array(SIDE * SIDE);
    for (let k = 0; k < use.length; k++)
      if (out[k * 3 + 1] || use[k]) {
        const [i, j] = [k % SIDE, (k / SIDE) | 0];
        for (let v = Math.max(0, j - near); v <= Math.min(SIDE - 1, j + near); v += 2)
          for (let u = Math.max(0, i - near); u <= Math.min(SIDE - 1, i + near); u++) taken[v * SIDE + u] = 1;
      }
    for (let j = 1; j < SIDE; j += 2)
      for (let i = 0; i < SIDE; i++) taken[j * SIDE + i] ||= taken[(j - 1) * SIDE + i];
    // Only pieces big enough for a house.
    const patch = Float32Array.from(doubt, (v, k) => (v && !taken[k] ? 1 : 0));
    open(patch, Math.round(5 / cell)).forEach((v, k) => {
      if (out[k * 3 + 1] || use[k]) return;
      if (v) {
        out[k * 3 + 2] = USE.blind;
        blind++;
      } else if (doubt[k] && !along[k]) out[k * 3 + 2] = USE.unsure;
    });
  }

  // Trees, moved to where the photo shows them.
  const W = 256 + 2 * M;
  for (let j = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++) {
      const k = (j * SIDE + i) * 3;
      if (out[k + 1]) continue;
      const u = (i + 0.5) / 2 - 0.5 + M - off.dx;
      const v = (j + 0.5) / 2 - 0.5 + M - off.dy;
      const n = (v | 0) * W + (u | 0);
      const [f, g] = [u % 1, v % 1];
      const h =
        (wood[n] * (1 - f) + wood[n + 1] * f) * (1 - g) + (wood[n + W] * (1 - f) + wood[n + W + 1] * f) * g;
      if (h >= 1.5) out[k] = packTree(h);
    }
  // Single trees people drew on the map, where the tree map saw nothing: mostly palms.
  for (const f of features(ground, 'land')) {
    if (f.type !== 1 || f.properties.class !== 'tree') continue;
    const tag = /"height":"([\d.]+)/.exec(String(f.properties.source_tags ?? ''));
    const high = Math.min(30, tag ? +tag[1] : 5);
    const p = wide(f.loadGeometry()[0][0]);
    const r = Math.max(1.2, Math.min(3, high / 4)) / cell;
    let taken = false;
    const each = (reach: number, use: (k: number, d: number) => void) => {
      for (let j = Math.max(0, Math.floor(p.y - reach)); j < Math.min(SIDE, p.y + reach); j++)
        for (let i = Math.max(0, Math.floor(p.x - reach)); i < Math.min(SIDE, p.x + reach); i++) {
          const d = Math.hypot(i + 0.5 - p.x, j + 0.5 - p.y);
          if (d <= reach) use((j * SIDE + i) * 3, d);
        }
    };
    each(3 / cell, (k) => (taken ||= out[k] > 0));
    if (!taken)
      each(
        r,
        (k, d) => !out[k + 1] && (out[k] = Math.max(out[k], packTree(high * (1 - 0.3 * (d / r) ** 2)))),
      );
  }
  // Street trees the map misses, off the photo: small, green, and on their own. Nobody knows how tall.
  const green = photographed(lat, west(x + 0.5, ZOOM))
    ? await greens(`${x >> 2}/${y >> 2}`).catch(missed(null))
    : null;
  if (green) {
    const [left, top] = [(x & 3) * 256, (y & 3) * 256];
    const lit = (k: number) => green[(top + (k >> 8)) * 1024 + left + (k & 255)] > 0.06;
    const been = new Uint8Array(65536);
    for (let from = 0; from < 65536; from++) {
      if (been[from] || !lit(from)) continue;
      const blob = [from];
      been[from] = 1;
      for (let n = 0; n < blob.length; n++) {
        const k = blob[n];
        for (const next of [k & 255 ? k - 1 : -1, (k & 255) < 255 ? k + 1 : -1, k - 256, k + 256])
          if (next >= 0 && next < 65536 && !been[next] && lit(next)) (blob.push(next), (been[next] = 1));
      }
      if (blob.length < 6) continue;
      const cells = blob.flatMap((k) => {
        const at = (k >> 8) * 2 * SIDE + (k & 255) * 2;
        return [at, at + 1, at + SIDE, at + SIDE + 1];
      });
      if (blob.length > 150) {
        for (const k of cells)
          if (!out[k * 3] && !out[k * 3 + 1] && !out[k * 3 + 2]) out[k * 3 + 2] = USE.leafy;
        continue;
      }
      if (cells.some((k) => out[k * 3])) continue;
      const free = cells.filter((k) => !out[k * 3 + 1] && out[k * 3 + 2] !== USE.water);
      if (free.length > cells.length * 0.6) for (const k of free) out[k * 3] = packTree(SAPLING);
    }
  }
  for (let k = 0; k < verge.length; k++)
    if (verge[k] && !out[k * 3] && !out[k * 3 + 1] && !out[k * 3 + 2]) out[k * 3 + 2] = USE.verge;
  if (report) {
    report.slip = off;
    report.blind = blind / use.length;
    report.added = (added / out.length) * 3;
    report.buildings = houses.filter((h) => h.cells.length).length;
    for (const h of houses) if (h.cells.length) report.known[h.how]++;
  }
  return { cells: out, whole };
}

export const pack = (cells: Uint8Array) =>
  sharp(cells, { raw: { width: SIDE, height: SIDE, channels: 3 } })
    .webp({ lossless: true, effort: 4 })
    .toBuffer();
