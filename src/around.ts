import { pixels, slopes } from './ground';
import { root } from './lang';
import {
  highest,
  lengthOf,
  photographed,
  placeOf,
  SIDE,
  squareAt,
  treeHeight,
  wallHeight,
  ZOOM,
} from './tiles';

export const TREE = 1;
export const HOUSE = 2;
/** Squares held at once: the one under your feet and the eight around it. */
const HELD = 3;
const N = HELD * SIDE;
/** The lie of the land, in points per side of a square. */
const UPS = 17;
const M = HELD * (UPS - 1) + 1;
/** The tallest thing in every patch of 16 cells, to walk past the low ones quickly. */
export const PATCH = 16;
const P = N / PATCH;
const RAD = Math.PI / 180;
export const EYE = 1.6;
/**
 * Where no photo lines the trees up, they can be metres off: over 57 towns, 9 in 10 were within 5 m.
 * There, a tree may stand anywhere this near. Lower ones only hide the Sun from someone right behind them.
 */
const LOOSE = 5;
const BUSH = 2.6;

type Square = {
  tall: Float32Array;
  kind: Uint8Array;
  use: Uint8Array;
  sure: Uint8Array;
  /** Which way the walls run, 0 to 63 for a quarter turn. */
  run: Uint8Array;
  crown: Uint8Array;
  solid: Uint8Array;
  roofs: Uint8Array;
  trunk: Uint8Array;
  up: Float32Array;
};
const GRIDS = ['kind', 'use', 'sure', 'run', 'crown', 'solid', 'roofs', 'trunk'] as const;

/** Unpacks one square, and softens it for the view: the grid is made of half-metre cells, the world is not. */
export function unpack(data: ArrayLike<number>): Omit<Square, 'up'> {
  const all = SIDE * SIDE;
  const s = {
    tall: new Float32Array(all),
    ...(Object.fromEntries(GRIDS.map((g) => [g, new Uint8Array(all)])) as Record<
      (typeof GRIDS)[number],
      Uint8Array
    >),
  };
  const { tall, kind, use, sure, run, crown, solid, roofs, trunk } = s;
  for (let k = 0; k < all; k++) {
    const [tree, house, more] = [data[k * 4], data[k * 4 + 1], data[k * 4 + 2]];
    if (house) {
      kind[k] = HOUSE;
      tall[k] = wallHeight(house);
      sure[k] = more & 3;
      run[k] = more >> 2;
    } else {
      use[k] = more;
      if (tree) [kind[k], tall[k]] = [TREE, treeHeight(tree)];
    }
  }
  for (let j = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++) {
      const k = j * SIDE + i;
      let [t, b, h] = [0, 0, 0];
      for (let v = -1; v <= 1; v++)
        for (let u = -1; u <= 1; u++) {
          const m = Math.max(0, Math.min(SIDE - 1, j + v)) * SIDE + Math.max(0, Math.min(SIDE - 1, i + u));
          if (kind[m] === TREE) t += tall[m];
          else if (kind[m]) {
            b++;
            h = Math.max(h, data[m * 4 + 1]);
          }
        }
      crown[k] = Math.min(255, (t / 9) * 5);
      solid[k] = b * 28;
      roofs[k] = h;
      if (kind[k] !== TREE || tall[k] < 3.5) continue;
      let peak = true;
      for (let v = Math.max(-4, -j); v <= Math.min(4, SIDE - 1 - j) && peak; v++)
        for (let u = Math.max(-4, -i); u <= Math.min(4, SIDE - 1 - i); u++) {
          const m = k + v * SIDE + u;
          if (kind[m] === TREE && (tall[m] > tall[k] || (tall[m] === tall[k] && m < k))) {
            peak = false;
            break;
          }
        }
      if (peak) trunk[k] = 1;
    }
  return s;
}

const kept = new Map<string, Promise<Square>>();
/** Outside the path only the lie of the land is asked for: there, no house can hide what isn't coming. */
function load(x: number, y: number, bare: boolean, busy: () => void) {
  const key = `${x}/${y}`;
  if (bare) return slopes(x, y, ZOOM, UPS).then((up) => ({ ...unpack(new Uint8Array(SIDE * SIDE * 4)), up }));
  let one = kept.get(key);
  if (!one) {
    const twice = <T>(ask: () => Promise<T>) =>
      ask().catch(() => new Promise((r) => setTimeout(r, 1500)).then(ask));
    const square = async (turns = 8): Promise<ImageData> => {
      const r = await fetch(root(`around/${key}.webp`));
      if (r.status !== 503 || !turns) return pixels(r);
      // A crowd. Not all of it back at the same moment.
      busy();
      await new Promise((r) => setTimeout(r, 4000 + Math.random() * 5000));
      return square(turns - 1);
    };
    one = Promise.all([twice(square), twice(() => slopes(x, y, ZOOM, UPS))]).then(([image, up]) => ({
      ...unpack(image.data),
      up,
    }));
    one.catch(() => kept.delete(key));
    kept.set(key, one);
    if (kept.size > 25) kept.delete(kept.keys().next().value!);
  }
  return one;
}

/**
 * Everything that stands around you. Metres go east and south from the corner of the square you started in,
 * and what is held moves along with you.
 */
export class Around {
  readonly tall = new Float32Array(N * N);
  readonly kind = new Uint8Array(N * N);
  readonly use = new Uint8Array(N * N);
  readonly sure = new Uint8Array(N * N);
  readonly run = new Uint8Array(N * N);
  readonly crown = new Uint8Array(N * N);
  readonly solid = new Uint8Array(N * N);
  readonly roofs = new Uint8Array(N * N);
  readonly trunk = new Uint8Array(N * N);
  /** The tallest tree that could stand on a cell after all, in quarters of a metre. */
  readonly stray = new Uint8Array(N * N);
  /** How many cells a tree can be off. */
  readonly loose: number;
  private readonly up = new Float32Array(M * M);
  private readonly patches = new Uint8Array(P * P);
  /** The tallest thing held, in metres. */
  top = 0;
  /** Changes whenever what is held does. */
  version = 0;
  /** Metres along a cell, and along a square. */
  readonly res: number;
  readonly size: number;
  /** The most a building of unknown height may stand here, in metres. */
  readonly flats: number;
  private readonly x0: number;
  private readonly y0: number;
  /** Cells from the start to the corner of what is held. */
  private ox = NaN;
  private oy = NaN;
  private bare = false;
  /** Whether the server has others to serve first. */
  queue = false;
  private state = new Uint8Array(HELD * HELD);
  private tops = new Float32Array(HELD * HELD);

  constructor(
    lat: number,
    lon: number,
    private readonly changed: () => void,
  ) {
    const p = squareAt(lat, lon);
    [this.x0, this.y0] = [Math.floor(p.x), Math.floor(p.y)];
    this.size = lengthOf(lat);
    this.res = this.size / SIDE;
    this.flats = highest(lat, lon);
    this.loose = photographed(lat, lon) ? 0 : Math.round(LOOSE / this.res);
  }

  metres(lat: number, lon: number) {
    const p = squareAt(lat, lon);
    return { x: (p.x - this.x0) * this.size, y: (p.y - this.y0) * this.size };
  }
  place(x: number, y: number) {
    return placeOf(this.x0 + x / this.size, this.y0 + y / this.size);
  }
  /** Where a part of the world picture at another zoom goes, in metres. */
  corner(zoom: number, x: number, y: number) {
    const k = 2 ** (ZOOM - zoom);
    return { x: (x * k - this.x0) * this.size, y: (y * k - this.y0) * this.size, size: this.size * k };
  }

  /** Cells along the side of what is held, and where it lies. */
  readonly side = N;
  held() {
    return { x: this.ox * this.res, y: this.oy * this.res, size: HELD * this.size };
  }

  /** Whether a point is in the middle square of what is held: nothing more to ask for. */
  holds(x: number, y: number) {
    return (
      Math.floor(x / this.size) - 1 === this.ox / SIDE && Math.floor(y / this.size) - 1 === this.oy / SIDE
    );
  }
  /**
   * Holds the squares around a point, and asks for those that are missing, the ones towards the Sun first.
   * Bare: without anything that stands on them.
   */
  follow(x: number, y: number, azimuth: number, bare = false) {
    const ox = (Math.floor(x / this.size) - 1) * SIDE;
    const oy = (Math.floor(y / this.size) - 1) * SIDE;
    if (ox === this.ox && oy === this.oy && bare === this.bare) return;
    [this.ox, this.oy, this.bare] = [ox, oy, bare];
    for (const g of [
      this.tall,
      this.kind,
      this.use,
      this.sure,
      this.crown,
      this.solid,
      this.roofs,
      this.trunk,
      this.stray,
    ])
      g.fill(0);
    this.up.fill(0);
    this.patches.fill(0);
    this.state.fill(0);
    this.tops.fill(0);
    this.top = 0;
    this.queue = false;
    this.version++;
    const [ahead, aside] = [x + 60 * Math.sin(azimuth * RAD), y - 60 * Math.cos(azimuth * RAD)];
    const far = (n: number) =>
      Math.hypot(
        (ox / SIDE + (n % HELD) + 0.5) * this.size - ahead,
        (oy / SIDE + Math.floor(n / HELD) + 0.5) * this.size - aside,
      );
    const order = Array.from({ length: HELD * HELD }, (_, n) => n).sort((a, b) => far(a) - far(b));
    for (const n of order) {
      const [i, j] = [n % HELD, Math.floor(n / HELD)];
      const still = () => this.ox === ox && this.oy === oy && this.bare === bare;
      const busy = () => {
        if (!still()) return;
        this.queue = true;
        this.changed();
      };
      load(this.x0 + ox / SIDE + i, this.y0 + oy / SIDE + j, bare, busy).then(
        (s) => {
          if (!still()) return;
          this.put(s, i, j);
          this.settle(n, 1);
        },
        () => still() && this.settle(n, 2),
      );
    }
  }
  /** Asks again for what came in vain. */
  again() {
    if (this.state.includes(2)) this.ox = NaN;
  }
  private settle(n: number, state: number) {
    this.state[n] = state;
    this.top = Math.max(...this.tops);
    this.version++;
    this.changed();
  }
  private put(s: Square, i: number, j: number) {
    for (let r = 0; r < SIDE; r++) {
      const to = (j * SIDE + r) * N + i * SIDE;
      this.tall.set(s.tall.subarray(r * SIDE, (r + 1) * SIDE), to);
      for (const g of GRIDS) this[g].set(s[g].subarray(r * SIDE, (r + 1) * SIDE), to);
    }
    for (let r = 0; r < UPS; r++)
      this.up.set(s.up.subarray(r * UPS, (r + 1) * UPS), (j * (UPS - 1) + r) * M + i * (UPS - 1));
    let top = 0;
    s.tall.forEach((t, k) => {
      if (!t) return;
      if (t > top) top = t;
      const p = ((j * SIDE + ((k / SIDE) | 0)) >> 4) * P + ((i * SIDE + (k % SIDE)) >> 4);
      if (t > this.patches[p]) this.patches[p] = Math.min(255, Math.ceil(t));
    });
    this.tops[j * HELD + i] = top;
    this.astray(i, j);
  }
  /** Lets the trees of a square reach as far as they can be off, into the next squares as well. */
  private astray(i: number, j: number) {
    const r = this.loose;
    if (!r) return;
    const [x0, y0] = [Math.max(0, i * SIDE - r), Math.max(0, j * SIDE - r)];
    const [w, h] = [
      Math.min(N, (i + 1) * SIDE + r) - x0 + 2 * r,
      Math.min(N, (j + 1) * SIDE + r) - y0 + 2 * r,
    ];
    const most = new Uint8Array(w * h);
    for (let v = Math.max(0, r - y0); v < Math.min(h, N + r - y0); v++)
      for (let u = Math.max(0, r - x0); u < Math.min(w, N + r - x0); u++) {
        const k = (y0 + v - r) * N + x0 + u - r;
        if (this.kind[k] === TREE && this.tall[k] > BUSH)
          most[v * w + u] = Math.min(255, Math.ceil(this.tall[k] * 4));
      }
    // The highest of 2r + 1 in a row, by looking ever further ahead.
    for (const step of [1, w])
      for (let have = 1; have < 2 * r + 1;) {
        const more = Math.min(have, 2 * r + 1 - have);
        for (let k = 0; k + more * step < most.length; k++)
          if (most[k + more * step] > most[k]) most[k] = most[k + more * step];
        have += more;
      }
    for (let v = 0; v < h - 2 * r; v++)
      this.stray.set(most.subarray(v * w, v * w + w - 2 * r), (y0 + v) * N + x0);
  }
  /** Nothing around this cell is taller than this. */
  patch(k: number) {
    return this.patches[((k / N) >> 4) * P + ((k % N) >> 4)];
  }

  /** The cell a point is in, or -1 past the edge of what is held. */
  cell(x: number, y: number) {
    const i = x / this.res - this.ox;
    const j = y / this.res - this.oy;
    return i >= 0 && j >= 0 && i < N && j < N ? (j | 0) * N + (i | 0) : -1;
  }
  /** 0 asked for but not here yet, 1 here, 2 asked for in vain, -1 not even asked for. */
  at(x: number, y: number) {
    const [i, j] = [Math.floor(x / this.size) - this.ox / SIDE, Math.floor(y / this.size) - this.oy / SIDE];
    return i >= 0 && j >= 0 && i < HELD && j < HELD ? this.state[j * HELD + i] : -1;
  }
  /** Whether everything from here towards the Sun has arrived. */
  known(x: number, y: number, azimuth: number, reach: number): 'yes' | 'soon' | 'no' {
    let worst: 'yes' | 'soon' | 'no' = 'yes';
    for (const side of [-3, 3])
      for (let d = 0; d <= reach; d += 25) {
        const a = (azimuth + side) * RAD;
        const s = this.at(x + Math.sin(a) * d, y - Math.cos(a) * d);
        if (s === 2) return 'no';
        if (s === 0) worst = 'soon';
      }
    return worst;
  }

  /** The ground itself, metres above the sea. */
  land(x: number, y: number) {
    const step = SIDE / (UPS - 1);
    const u = Math.max(0, Math.min(M - 1.001, (x / this.res - this.ox) / step));
    const v = Math.max(0, Math.min(M - 1.001, (y / this.res - this.oy) / step));
    const i = u | 0;
    const j = v | 0;
    const f = u - i;
    const g = v - j;
    const k = j * M + i;
    const z = this.up;
    return (z[k] * (1 - f) + z[k + 1] * f) * (1 - g) + (z[k + M] * (1 - f) + z[k + M + 1] * f) * g;
  }
  eye(x: number, y: number) {
    const k = this.cell(x, y);
    return this.land(x, y) + EYE + (k >= 0 && this.kind[k] === HOUSE ? this.tall[k] : 0);
  }
  /** In between the cells of a softened grid. */
  between(g: Uint8Array, x: number, y: number) {
    const u = x / this.res - this.ox - 0.5;
    const v = y / this.res - this.oy - 0.5;
    if (u < 0 || v < 0 || u >= N - 1 || v >= N - 1) return 0;
    const i = u | 0;
    const j = v | 0;
    const f = u - i;
    const k = j * N + i;
    return (g[k] * (1 - f) + g[k + 1] * f) * (1 - v + j) + (g[k + N] * (1 - f) + g[k + N + 1] * f) * (v - j);
  }

  private yards = { version: -1, open: new Uint8Array(0) };
  /** Whether people can walk there: open ground that leads out to the streets, not a yard between walls. */
  walkable(k: number) {
    const H = N / 2;
    if (this.yards.version !== this.version) {
      const open = new Uint8Array(H * H);
      const free = (n: number) => {
        const m = Math.floor(n / H) * 2 * N + (n % H) * 2;
        return this.kind[m] !== HOUSE && this.kind[m + 1] !== HOUSE && this.kind[m + N] !== HOUSE;
      };
      const todo: number[] = [];
      const add = (n: number) => {
        if (open[n] || !free(n)) return;
        open[n] = 1;
        todo.push(n);
      };
      for (let i = 0; i < H; i++) for (const n of [i, (H - 1) * H + i, i * H, i * H + H - 1]) add(n);
      for (let n = 0; n < H * H; n++) if (this.use[Math.floor(n / H) * 2 * N + (n % H) * 2] === 1) add(n);
      while (todo.length) {
        const n = todo.pop()!;
        const i = n % H;
        if (i) add(n - 1);
        if (i < H - 1) add(n + 1);
        if (n >= H) add(n - H);
        if (n < H * (H - 1)) add(n + H);
      }
      this.yards = { version: this.version, open };
    }
    return !this.kind[k] && !this.use[k] && !!this.yards.open[(Math.floor(k / N) >> 1) * H + ((k % N) >> 1)];
  }
}
