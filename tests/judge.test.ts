import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ECLIPSES } from '../src/eclipse';
import { packTree, packWall, SIDE, USE } from '../src/tiles';

/** A made-up world: what stands on each cell, counted from the corner of the square one starts in. */
type Cell = { tree?: number; wall?: number; sure?: number; use?: number } | null;
const world = vi.hoisted(() => ({ at: (_i: number, _j: number): unknown => null, corner: [0, 0] }));
vi.mock('../src/ground', () => ({
  slopes: async (_x: number, _y: number, _z: number, n: number) => new Float32Array(n * n),
  pixels: async (r: { url: string }) => {
    const [x, y] = /(\d+)\/(\d+)\.webp/.exec(r.url)!.slice(1).map(Number);
    const data = new Uint8Array(SIDE * SIDE * 4);
    for (let j = 0; j < SIDE; j++)
      for (let i = 0; i < SIDE; i++) {
        const c = world.at((x - world.corner[0]) * SIDE + i, (y - world.corner[1]) * SIDE + j) as Cell;
        if (!c) continue;
        const k = (j * SIDE + i) * 4;
        if (c.tree) data[k] = packTree(c.tree);
        if (c.wall) data[k + 1] = packWall(c.wall);
        data[k + 2] = c.wall ? (c.sure ?? 0) : (c.use ?? 0);
      }
    return { data };
  },
}));
const { Around } = await import('../src/around');
const { dayAt, HILL, Hills, inFront, judge, nearest, outside } = await import('../src/judge');
const { squareAt } = await import('../src/tiles');

// Estepona: the Sun stands 41 degrees up in the east when it gets dark.
const [LAT, LON] = [36.42342, -5.14723];
const eclipse = ECLIPSES.find((e) => e.date === '2027-08-02')!;
const day = dayAt(eclipse, LAT, LON);
beforeEach(() => {
  vi.stubGlobal('document', { baseURI: 'http://x/', documentElement: { dataset: {} } });
  vi.stubGlobal('fetch', async (url: URL) => ({ url: String(url) }));
});
let turn = 0;
async function stand(at: (east: number, south: number) => Cell) {
  // Each world on its own square: squares are remembered.
  const lon = LON + ++turn * 0.02;
  const p = squareAt(LAT, lon);
  world.corner = [Math.floor(p.x), Math.floor(p.y)];
  let left = 9;
  let done = () => {};
  const ready = new Promise<void>((r) => (done = r));
  const a = new Around(LAT, lon, () => --left || done());
  const me = a.metres(LAT, lon);
  world.at = (i, j) => at((i + 0.5) * a.res - me.x, (j + 0.5) * a.res - me.y);
  a.follow(me.x, me.y, day.local.azimuth);
  await ready;
  return { a, ...me, here: () => judge(a, null, day, me.x, me.y) };
}
const { altitude } = day.local;
/** How tall something must be to touch the Sun from so far away. */
const touch = (far: number) => 1.6 + far * Math.tan((altitude * Math.PI) / 180);
const wall =
  (far: number, tall: number, more = {}) =>
  (e: number) =>
    e > far && e < far + 8 ? { wall: tall, ...more } : null;

describe('the answer', () => {
  it('is yes with nothing around', async () => {
    const w = await stand(() => null);
    expect(w.here()).toMatchObject({ sight: 'clear', blind: false, on: 'ground' });
  });
  it('is no behind a wall, and says which', async () => {
    const w = await stand(wall(20, touch(20) + 8));
    const { sight, thing } = w.here();
    expect(sight).toBe('hidden');
    expect(thing!.far).toBeGreaterThan(18);
    expect(thing!.far).toBeLessThan(23);
  });
  it('does not mind a wall on the other side', async () => {
    const w = await stand((e) => (e < -10 && e > -30 ? { wall: 60 } : null));
    expect(w.here().sight).toBe('clear');
  });
  it('is too close to call when a wall ends about where the Sun is', async () => {
    const w = await stand(wall(20, touch(20)));
    expect(w.here().sight).toBe('close');
  });
  it('never says yes when the wall could be a little taller than measured', async () => {
    for (const far of [8, 20, 60]) {
      const w = await stand(wall(far, touch(far) - 1.5, { sure: 1 }));
      expect(w.here().sight).not.toBe('clear');
    }
  });
  it('does not trust a building nobody measured', async () => {
    const w = await stand(wall(20, 7, { sure: 3 }));
    expect(w.here()).toMatchObject({ sight: 'close', thing: { untold: true } });
    // From far enough away, not even a block of flats would matter.
    const far = await stand(wall(60, 7, { sure: 3 }));
    expect(far.here().sight).toBe('clear');
  });
  it('sees trees, and the one overhead', async () => {
    const behind = await stand((e) => (e > 6 && e < 12 ? { tree: 14 } : null));
    expect(behind.here().sight).toBe('hidden');
    const under = await stand((e, s) => (Math.hypot(e, s) < 4 ? { tree: 9 } : null));
    expect(under.here().on).toBe('tree');
  });
  it('says so where the map misses buildings', async () => {
    const w = await stand((e) => (e > 5 && e < 40 ? { use: USE.blind } : null));
    expect(w.here().blind).toBe(true);
    const far = await stand((e) => (e > 80 ? { use: USE.blind } : null));
    expect(far.here().blind).toBe(false);
  });
  it('names the building nobody measured, not the tree on its front', async () => {
    const w = await stand((e) =>
      e > 9 && e < 11 ? { tree: touch(9) + 0.4 } : e >= 11 && e < 30 ? { wall: 7, sure: 3 } : null,
    );
    const front = inFront(w.a, null, day, w.x, w.y, day.local.max).thing!;
    const { sight, thing } = w.here();
    expect(sight).toBe('close');
    expect(thing!.kind).not.toBe(front.kind);
    expect(thing!.untold).toBe(true);
  });
  it('does not take a roof for a tree where no building is drawn', async () => {
    const w = await stand((e) => (e > 5 && e < 40 ? { tree: 14, use: USE.blind } : null));
    expect(w.here()).toMatchObject({ sight: 'close', blind: true });
  });
  it('does not trust a view along a wall', async () => {
    const w = await stand((e, s) => (e > -5 && e < 40 && s < -1 && s > -20 ? { wall: 20 } : null));
    expect(w.here().sight).toBe('close');
    const off = await stand((e, s) => (e > -5 && e < 40 && s < -9 && s > -20 ? { wall: 20 } : null));
    expect(off.here().sight).toBe('clear');
  });
});

/** Hills of the same height all around. */
const ridge = (angle: number) =>
  new Hills({ local: () => ({ x: 0, y: 0 }), skyline: () => ({ angle, far: 1900 }) } as never);

describe('the answer, the view and the map', () => {
  it('name the nearest thing, and the hill behind it', async () => {
    const w = await stand(wall(20, touch(20) + 8));
    const hills = ridge(altitude + 5);
    const both = judge(w.a, hills, day, w.x, w.y);
    expect(both).toMatchObject({
      sight: 'hidden',
      thing: { tall: expect.any(Number) },
      hill: { kind: HILL },
    });
    expect(both.thing!.kind).not.toBe(HILL);
    const open = await stand(() => null);
    expect(judge(open.a, hills, day, open.x, open.y)).toMatchObject({
      sight: 'hidden',
      thing: { kind: HILL },
    });
  });
  it('always agree', async () => {
    let seed = 7;
    const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const seen = { clear: 0, close: 0, hidden: 0 };
    for (let n = 0; n < 14; n++) {
      const things = Array.from({ length: 5 }, () => ({
        e: 3 + chance() * 60,
        s: (chance() - 0.5) * 30,
        r: 2 + chance() * 7,
        tall: 3 + chance() * 30,
        tree: chance() > 0.5,
        sure: Math.floor(chance() * 4),
      }));
      const w = await stand((e, s) => {
        const t = things.find((t) => Math.hypot(e - t.e, s - t.s) < t.r);
        return t ? (t.tree ? { tree: t.tall } : { wall: t.tall, sure: t.sure }) : null;
      });
      const hills = chance() > 0.7 ? ridge(altitude + (chance() - 0.5) * 12) : null;
      const answer = judge(w.a, hills, day, w.x, w.y);
      // What the map crosses out and the view covers, in the middle of the dark.
      const front = inFront(w.a, hills, day, w.x, w.y, day.local.max);
      const drawn = front.thing ?? front.hill;
      seen[answer.sight]++;
      if (answer.sight === 'clear') expect(drawn).toBeNull();
      if (answer.sight === 'hidden') expect(drawn).not.toBeNull();
      if (drawn) expect(answer.thing).toMatchObject({ kind: drawn.kind, far: drawn.far });
    }
    expect(Math.min(...Object.values(seen))).toBeGreaterThan(0);
  }, 240000);
});

describe('the way out', () => {
  it('goes somewhere clear, never through what is unknown', async () => {
    const w = await stand((e, s) => (e > 4 && e < 14 && Math.abs(s) < 40 ? { wall: 18 } : null));
    expect(w.here().sight).toBe('hidden');
    const out = nearest(w.a, null, day, w.x, w.y)!;
    expect(out.r).toBeGreaterThan(5);
    expect(judge(w.a, null, day, out.x, out.y).sight).toBe('clear');
    expect(w.a.known(out.x, out.y, day.local.azimuth, 30)).toBe('yes');
  });
  it('stays out of the gaps where the map misses buildings', async () => {
    // A wall in front, and open ground only in a strip between blocks nobody mapped.
    const w = await stand((e, s) => {
      if (e > 4 && e < 14 && Math.abs(s) < 60) return { wall: 18 };
      return e > -24 && e < -20 ? null : e < -14 && e > -60 ? { use: USE.blind } : null;
    });
    const out = nearest(w.a, null, day, w.x, w.y)!;
    expect(out.x - w.x < -10 && out.x - w.x > -60).toBe(false);
  });
  it('sends nobody where a building or a tree may be missing', async () => {
    for (const use of [USE.unsure, USE.leafy]) {
      const w = await stand((e, s) => {
        if (e > 4 && e < 14 && Math.abs(s) < 60) return { wall: 18 };
        return e < -10 && e > -60 ? { use } : null;
      });
      const out = nearest(w.a, null, day, w.x, w.y)!;
      const k = w.a.cell(out.x, out.y);
      expect(w.a.use[k]).toBe(USE.open);
      // Nor right behind it.
      expect(out.x - w.x < -60 && out.x - w.x > -63).toBe(false);
    }
  });
  it('sends nobody beside a big road, though the view across it is fine', async () => {
    const w = await stand((e, s) => {
      if (e > 4 && e < 14 && Math.abs(s) < 60) return { wall: 18 };
      return e < -10 && e > -60 ? { use: USE.verge } : null;
    });
    const out = nearest(w.a, null, day, w.x, w.y)!;
    expect(w.a.use[w.a.cell(out.x, out.y)]).toBe(USE.open);
    expect(judge(w.a, null, day, w.x - 30, w.y).sight).toBe('clear');
  });
  it('takes a street six metres wide where there is nothing wider', async () => {
    // It runs straight towards the Sun, 20 m from the door.
    const t = (day.sun(day.local.max).azimuth * Math.PI) / 180;
    const across = (e: number, s: number) => e * Math.cos(t) + s * Math.sin(t);
    const w = await stand((e, s) => (Math.abs(across(e, s) - 20) < 3 ? null : { wall: 9 }));
    const out = nearest(w.a, null, day, w.x, w.y)!;
    expect(Math.abs(across(out.x - w.x, out.y - w.y) - 20)).toBeLessThan(0.6);
  });
  it('gives up where there is nowhere to go', async () => {
    const w = await stand((e, s) => (Math.hypot(e, s) < 3 ? null : { wall: 30 }));
    expect(nearest(w.a, null, day, w.x, w.y)).toBeNull();
  });
  it('starts next to the hotel, not on its roof', async () => {
    const w = await stand((e, s) => (Math.abs(e) < 10 && Math.abs(s) < 10 ? { wall: 12 } : null));
    expect(w.here().on).toBe('roof');
    const o = outside(w.a, w.x, w.y)!;
    expect(judge(w.a, null, day, o.x, o.y).on).toBe('ground');
    expect(Math.hypot(o.x - w.x, o.y - w.y)).toBeLessThan(16);
  });
  it('starts on the sand, not in the sea', async () => {
    const w = await stand((e) => (e < 120 ? { use: USE.water } : null));
    expect(w.here().on).toBe('water');
    const o = outside(w.a, w.x, w.y)!;
    expect(judge(w.a, null, day, o.x, o.y).on).toBe('ground');
    expect(o.x - w.x).toBeGreaterThan(120);
    expect(o.x - w.x).toBeLessThan(140);
  });
});
