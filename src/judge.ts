import { EYE, HOUSE, TREE, type Around } from './around';
import type { Eclipse, Local } from './eclipse';
import { localEclipse, skyAt, type Sky } from './eclipse';
import type { Ground } from './ground';
import { USE } from './tiles';

const RAD = Math.PI / 180;
export const HILL = 3;
/** How far things on the ground are looked at one by one. Past that, only hills count. */
export const REACH = 320;

/** One eclipse seen from one place: when, and where the Sun is at any moment. */
export type Day = { eclipse: Eclipse; local: Local; from: number; to: number; sun(when: number): Sky };
export function dayAt(eclipse: Eclipse, lat: number, lon: number): Day {
  const local = localEclipse(eclipse, lat, lon);
  const none = local.kind === 'none';
  return {
    eclipse,
    local,
    from: none ? local.max - 3600e3 : local.first,
    to: none ? local.max + 3600e3 : local.last,
    sun: (when) => skyAt(eclipse, lat, lon, when),
  };
}

/** The hills all around, from one point. Looked at again only after a few steps. */
export class Hills {
  private seen = new Map<number, { angle: number; far: number }>();
  private x = NaN;
  private y = NaN;
  constructor(readonly ground: Ground) {}
  from(lat: number, lon: number) {
    const { x, y } = this.ground.local(lat, lon);
    if (Math.hypot(x - this.x, y - this.y) < 40) return;
    [this.x, this.y] = [x, y];
    this.seen.clear();
  }
  towards(azimuth: number) {
    const a = ((Math.round(azimuth) % 360) + 360) % 360;
    let one = this.seen.get(a);
    if (!one) this.seen.set(a, (one = this.ground.skyline(this.x, this.y, a)));
    return one;
  }
  angle(azimuth: number) {
    const i = Math.floor(azimuth);
    const f = azimuth - i;
    return this.towards(i).angle * (1 - f) + this.towards(i + 1).angle * f;
  }
}

/** What stands highest one way. `untold` when nobody knows how high. */
export type Thing = { kind: number; far: number; tall: number; untold?: boolean };
export type Look = {
  /** The highest thing one way, in degrees: as measured, and at the most and the least it can be. */
  angle: number;
  most: number;
  least: number;
  thing: Thing | null;
  /** The one that could stand highest. */
  maybe: Thing | null;
  /** How high a building could stand where the map may miss one. */
  unseen: number;
  /** The same, or a tree, where there is less reason to think so: enough not to send anyone there. */
  unsure: number;
};

/**
 * Heights come from satellites. How wrong each can be, in metres: so much, and so much more per metre of height.
 * Buildings first: told by the map, then seen from space.
 */
const WALLS = [
  [0.7, 0.08],
  [1.8, 0.1],
];
const LEAVES = [1, 0.12];
/** Nobody knows how high: a house at most, or anything up to a block of flats. */
const SMALL = 2;
const HOUSES = 11;
/** The most and the least a thing can stand above the ground. Promising a view that is not there is worse than the other way round: the doubt leans that way. */
function doubt(kind: number, sure: number, tall: number, flats: number) {
  if (kind === HOUSE && sure >= SMALL)
    return sure === SMALL ? [Math.max(tall, HOUSES), 2.5] : [Math.max(tall, flats), 3];
  const [some, more] = kind === TREE ? LEAVES : WALLS[sure];
  const wrong = some + more * tall;
  return [tall + wrong, tall - wrong / 2];
}

/**
 * Something a little to the side may well stand in front: nobody stands exactly on the dot, and maps drawn from
 * space put buildings metres off.
 */
const ASIDE = [1.5, 3];
/** A tree no map knows. */
const WILD = 12;

/** `aside`: the same way, but so many metres to the side, and not what is right beside you. */
export function look(a: Around, x: number, y: number, azimuth: number, reach = REACH, aside = 0): Look {
  const s = Math.sin(azimuth * RAD);
  const c = -Math.cos(azimuth * RAD);
  const eye = a.eye(x, y);
  const from = a.cell(x, y);
  const roof = from >= 0 && a.kind[from] === HOUSE;
  let [best, most, least] = [-9, -9, -9];
  let [thing, maybe]: (Thing | null)[] = [null, null];
  let [unseen, unsure] = [-9, -9];
  for (let d = aside ? 4 : roof ? 3 : 0.75; d < reach; d += a.res) {
    const px = x + s * d - c * aside;
    const py = y + c * d + s * aside;
    const k = a.cell(px, py);
    if (k < 0) break;
    const kind = a.kind[k];
    const z = a.land(px, py) - eye;
    if (a.stray[k]) {
      const tall = a.stray[k] / 4;
      const up = (z + doubt(TREE, 0, tall, 0)[0]) / Math.max(0.5, d - 1.5);
      if (up > most) [most, maybe] = [up, { kind: TREE, far: d, tall }];
    }
    if (!kind) {
      const use = a.use[k];
      const may = (tall: number) => (z + tall) / Math.max(0.5, d - 1.5);
      if (use === USE.blind) unseen = Math.max(unseen, may(a.flats));
      // Towers are only missing where hardly anything is measured.
      else if (use === USE.unsure) unsure = Math.max(unsure, may(a.flats > 25 ? a.flats : HOUSES));
      else if (use === USE.leafy) unsure = Math.max(unsure, may(WILD));
      const t = z / d;
      if (t > best && d > 20) {
        best = t;
        thing = { kind: HILL, far: d, tall: 0 };
        if (t > most) [most, maybe] = [t, thing];
        least = Math.max(least, t);
      }
      continue;
    }
    const tall = a.tall[k];
    // The tree map takes roofs for trees where no building is drawn.
    if (kind === TREE && a.use[k] === USE.blind)
      unseen = Math.max(unseen, (z + a.flats) / Math.max(0.5, d - 1.5));
    const t = (z + tall) / d;
    if (t > best) {
      best = t;
      thing = { kind, far: d, tall };
      if (kind === HOUSE && a.sure[k] >= SMALL) thing.untold = true;
    }
    const [tallest, lowest] = doubt(kind, a.sure[k], tall, a.flats);
    const up = (z + tallest) / Math.max(0.5, d - 1.5);
    const low = (z + lowest) / (d + 0.7);
    if (up > most) {
      most = up;
      maybe = { kind, far: d, tall, untold: kind === HOUSE && a.sure[k] >= SMALL };
    }
    if (low > least) least = low;
  }
  const degrees = (t: number) => (t === -9 ? -90 : Math.atan(t) / RAD);
  return {
    angle: degrees(best),
    most: degrees(most),
    least: degrees(least),
    thing,
    maybe,
    unseen: degrees(unseen),
    unsure: degrees(Math.max(unseen, unsure)),
  };
}

/** What hides the Sun at one moment, as measured: the same for the answer, the view and the map. */
export function inFront(a: Around, hills: Hills | null, day: Day, x: number, y: number, when: number) {
  const sun = day.sun(when);
  const l = look(a, x, y, sun.azimuth);
  const far = hills && { angle: hills.angle(sun.azimuth), far: hills.towards(sun.azimuth).far };
  return {
    sun,
    look: l,
    thing: l.thing && l.angle > sun.altitude ? l.thing : null,
    hill: far && far.angle > sun.altitude ? { kind: HILL, far: far.far, tall: 0 } : null,
  };
}

export type Answer = {
  /** Whether the Sun is in sight for all of the dark. */
  sight: 'clear' | 'close' | 'hidden';
  /** What stands in the way, the nearest first. */
  thing: Thing | null;
  /** The hill behind it, when that hides the Sun as well. */
  hill: Thing | null;
  /** The view shows the Sun free, so words about something hiding it need a reason. */
  open: boolean;
  blind: boolean;
  on: 'ground' | 'roof' | 'water' | 'tree';
};

/** Everything there is to say about one spot, for the minutes that matter. */
export function judge(a: Around, hills: Hills | null, day: Day, x: number, y: number): Answer {
  const { start, max, end } = day.local;
  let blind = false;
  /** Room above the highest thing it could be, at worst. */
  let worst = 90;
  let maybe: Thing | null = null;
  const meet = (room: number, thing: Thing | null) => {
    if (room < worst) [worst, maybe] = [room, thing];
  };
  for (const when of [start, max, end]) {
    const sun = day.sun(when);
    const wide = Math.min(6, 0.7 / Math.cos(sun.altitude * RAD));
    const see = (l: Look) => {
      blind ||= l.unseen > sun.altitude;
      meet(sun.altitude - l.most, l.maybe);
    };
    for (const side of [-wide, 0, wide]) see(look(a, x, y, sun.azimuth + side));
    const off = ASIDE[+!!a.loose];
    for (const aside of [-off, off]) see(look(a, x, y, sun.azimuth, REACH, aside));
    const far = hills?.towards(sun.azimuth);
    if (far) meet(sun.altitude - far.angle - 0.5, { kind: HILL, far: far.far, tall: 0 });
  }
  // Hidden means hidden at the middle of it, even if everything is a little lower than measured.
  const front = inFront(a, hills, day, x, y, max);
  const { altitude, azimuth } = front.sun;
  // Where no building is drawn, what the tree map calls a tree may be one.
  const guessed = blind && front.thing?.kind === TREE;
  const near = front.thing && front.look.least > altitude && !guessed ? front.thing : null;
  const hill = front.hill && hills!.angle(azimuth) - 0.3 > altitude ? front.hill : null;
  const k = a.cell(x, y);
  const on =
    k < 0
      ? 'ground'
      : a.kind[k] === HOUSE
        ? 'roof'
        : // Lower than that is a bush beside you.
          a.kind[k] === TREE && a.tall[k] > 2.6 && a.use[k] !== USE.blind
          ? 'tree'
          : a.use[k] === USE.water
            ? 'water'
            : 'ground';
  const hidden = near || hill;
  // Trees on a wall are often the wall itself: name what could stand highest.
  const doubted = !hidden && front.thing?.kind === TREE && (maybe as Thing | null)?.untold;
  return {
    sight: hidden ? 'hidden' : worst > 0.3 ? 'clear' : 'close',
    // What the view shows in front of the Sun comes first, then what could be.
    thing: (doubted ? null : front.thing) ?? hidden ?? front.hill ?? maybe,
    hill: hidden ? hill : null,
    open: !front.thing && !front.hill,
    blind,
    on,
  };
}

/**
 * The nearest place on foot, off the road, with room to spare around it. A place that is recommended by name asks for
 * more: `room` metres that are just as good on every side, and whatever else `only` wants.
 */
export function nearest(
  a: Around,
  hills: Hills | null,
  day: Day,
  x: number,
  y: number,
  room?: number,
  only: (x: number, y: number) => boolean = () => true,
) {
  const { altitude, azimuth } = day.sun(day.local.max);
  const reach = Math.min(REACH, (a.top + a.flats) / Math.tan(Math.max(4, altitude) * RAD));
  // A hill stays in the way for longer than anyone walks.
  if (hills && hills.angle(azimuth) > altitude + 1) return null;
  const good = (px: number, py: number) => {
    const k = a.cell(px, py);
    // Never somewhere that has not arrived yet: it looks empty.
    if (k < 0 || !a.walkable(k) || a.known(px, py, azimuth, reach) !== 'yes') return false;
    const l = look(a, px, py, azimuth, reach);
    return altitude - Math.max(l.most, l.unsure) > 1.5;
  };
  // Where the map misses buildings, a gap between two of them may well be one.
  const open = (px: number, py: number) => {
    for (let t = 0; t < 6.28; t += 0.785) {
      const k = a.cell(px + Math.cos(t) * 7, py + Math.sin(t) * 7);
      if (k >= 0 && !a.kind[k] && a.use[k] === USE.blind) return false;
    }
    return true;
  };
  /** `spare`: metres that must be just as good on every side. */
  const within = (far: number, spare: number) => {
    for (let r = 2; r < far; r += r < 40 ? 1 : 2.5) {
      const n = Math.max(8, Math.round((2 * Math.PI * r) / (r < 40 ? 1.5 : 4)));
      for (let i = 0; i < n; i++) {
        const t = (i / n) * 2 * Math.PI;
        const [px, py] = [x + Math.cos(t) * r, y + Math.sin(t) * r];
        if (
          good(px, py) &&
          open(px, py) &&
          good(px + spare, py) &&
          good(px - spare, py) &&
          good(px, py + spare) &&
          good(px, py - spare) &&
          only(px, py) &&
          judge(a, hills, day, px, py).sight === 'clear'
        )
          return { x: px, y: py, r };
      }
    }
    return null;
  };
  // Phones are a few metres off, and so are maps. In a dense old town less room is better than a long walk.
  return room ? within(420, room) : (within(150, 3.5) ?? within(420, 2.5));
}

/**
 * A dot on the map is often the middle of a roof, or in the sea off a beach: start on the pavement next to it, or on
 * the sand. Null as long as the map on the way there has not arrived.
 */
export function outside(a: Around, x: number, y: number) {
  const free = (px: number, py: number) => {
    const k = a.cell(px, py);
    return k >= 0 && a.at(px, py) === 1 && !a.kind[k] && a.use[k] !== USE.water;
  };
  const from = a.cell(x, y);
  const wet = from >= 0 && !a.kind[from] && a.use[from] === USE.water;
  if (from < 0 || (a.kind[from] !== HOUSE && !wet)) return { x, y };
  const [far, step, room] = wet ? [400, 2, 6] : [80, 0.5, 1.5];
  for (let r = 0; r < far; r += step)
    for (let t = 0; t < 6.28; t += wet ? 0.1 : 0.3) {
      const [px, py] = [x + Math.cos(t) * r, y + Math.sin(t) * r];
      if (a.at(px, py) === 0) return null;
      if (
        free(px, py) &&
        free(px + room, py) &&
        free(px - room, py) &&
        free(px, py + room) &&
        free(px, py - room)
      )
        return { x: px, y: py };
    }
  return { x, y };
}

/** Whether the Sun reaches one point: the quick version, asked for every dot of the map. */
export function shaded(
  a: Around,
  x: number,
  y: number,
  s: number,
  c: number,
  slope: number,
  end: number,
  step: number,
) {
  const eye = a.land(x, y) + EYE;
  for (let d = 0.75; d < end; d += step) {
    const m = a.cell(x + s * d, y + c * d);
    if (m < 0) return false;
    const need = d * slope - 8;
    if (a.patch(m) < need) {
      // Nothing tall enough anywhere near: take a longer stride.
      d += 1.8;
      continue;
    }
    if (a.kind[m] && a.tall[m] > need && a.land(x + s * d, y + c * d) + a.tall[m] - eye > d * slope)
      return true;
  }
  return false;
}
