// Local circumstances of a solar eclipse from its Besselian elements. No network, no library.
import coming from './data/coming.json' with { type: 'json' };

export type Elements = {
  /** Hour of day (Terrestrial Time) the polynomials are centred on. */
  t0: number;
  x: number[];
  y: number[];
  d: number[];
  mu: number[];
  l1: number[];
  l2: number[];
  tanF1: number;
  tanF2: number;
};

/** Dark, or a ring of fire around a Moon too small to cover the Sun. */
export type Kind = 'total' | 'ring';

export type Eclipse = {
  date: string;
  kind: Kind;
  elements: Elements;
  /** Terrestrial Time minus Universal Time, in seconds. */
  deltaT: number;
};

/** One of the eclipses worth planning for, with what there is to say about it as a whole. */
export type Coming = Eclipse & {
  /** Countries by code, and parts of them by the names in src/lang. */
  where: string;
  saros: number;
  gamma: number;
  size: number;
  /** Longest darkness or ring, in seconds, and the width of the path there, in km. */
  longest: number;
  width: number;
  top: number[];
};

type Row = (number | number[])[];
const toElements = (r: Row): Elements => ({
  t0: r[0] as number,
  x: r[1] as number[],
  y: r[2] as number[],
  d: r[3] as number[],
  mu: r[4] as number[],
  l1: r[5] as number[],
  l2: r[6] as number[],
  tanF1: r[7] as number,
  tanF2: r[8] as number,
});

// Measured every ten years from 1900 to 2020, then a guess: the Earth has been keeping good time lately.
const MEASURED = [-2.8, 10.5, 21.2, 24, 24.3, 29.1, 33.1, 40.2, 50.5, 56.9, 63.8, 66.1, 69.4];
export function deltaT(year: number) {
  const i = (year - 1900) / 10;
  if (i < 0) return MEASURED[0];
  if (i < MEASURED.length - 1)
    return MEASURED[Math.floor(i)] + (i % 1) * (MEASURED[Math.floor(i) + 1] - MEASURED[Math.floor(i)]);
  const past = Math.max(0, year - 2028);
  return 69.2 + 0.2 * past + 0.0035 * past * past;
}

const make = (date: string, kind: Kind, elements: Row): Eclipse => ({
  date,
  kind,
  elements: toElements(elements),
  deltaT: deltaT(+date.slice(0, 4)),
});

/** Every eclipse to travel for, up to 2050. */
export const ECLIPSES: Coming[] = coming.map((c) => ({
  ...c,
  ...make(c.date, c.kind as Kind, c.elements as Row),
}));

const RAD = Math.PI / 180;
const FLATTENING = 0.99664719;
/** Altitude of the Sun's centre when its top edge touches the horizon. */
const HORIZON = -0.8;

const poly = (c: number[], t: number) => {
  let v = 0;
  for (let i = c.length - 1; i >= 0; i--) v = v * t + c[i];
  return v;
};

type Moment = {
  /** Shadow axis seen from the observer, in Earth radii: east, north. */
  u: number;
  v: number;
  m: number;
  /** Radii of the penumbra and umbra at the observer. */
  l1: number;
  l2: number;
  altitude: number;
  hourAngle: number;
  declination: number;
};

function momentAt({ elements: e, deltaT }: Eclipse, lat: number, lon: number, t: number): Moment {
  const reduced = Math.atan(FLATTENING * Math.tan(lat * RAD));
  const rs = FLATTENING * Math.sin(reduced);
  const rc = Math.cos(reduced);
  const d = poly(e.d, t) * RAD;
  const h = (poly(e.mu, t) + lon - 0.00417807 * deltaT) * RAD;
  const sinD = Math.sin(d);
  const cosD = Math.cos(d);
  const xi = rc * Math.sin(h);
  const eta = rs * cosD - rc * Math.cos(h) * sinD;
  const zeta = rs * sinD + rc * Math.cos(h) * cosD;
  const u = poly(e.x, t) - xi;
  const v = poly(e.y, t) - eta;
  const sinAlt = Math.sin(lat * RAD) * sinD + Math.cos(lat * RAD) * cosD * Math.cos(h);
  return {
    u,
    v,
    m: Math.hypot(u, v),
    l1: poly(e.l1, t) - zeta * e.tanF1,
    l2: poly(e.l2, t) - zeta * e.tanF2,
    altitude: Math.asin(sinAlt) / RAD,
    hourAngle: h,
    declination: d,
  };
}

/** Share of the Sun's face covered, for radii s (Sun) and k (Moon) and centre distance d. */
export function coverage(s: number, k: number, d: number) {
  if (d >= s + k) return 0;
  if (d <= k - s) return 1;
  if (d <= s - k) return (k * k) / (s * s);
  const a = Math.acos((s * s + d * d - k * k) / (2 * s * d));
  const b = Math.acos((k * k + d * d - s * s) / (2 * k * d));
  return (s * s * (a - Math.sin(2 * a) / 2) + k * k * (b - Math.sin(2 * b) / 2)) / (Math.PI * s * s);
}

/** Time (hours from t0) when the shadow axis passes closest. */
function closest(e: Eclipse, lat: number, lon: number) {
  let t = 0;
  for (let i = 0; i < 12; i++) {
    const a = momentAt(e, lat, lon, t - 0.01);
    const b = momentAt(e, lat, lon, t + 0.01);
    const du = (b.u - a.u) / 0.02;
    const dv = (b.v - a.v) / 0.02;
    const step = -(((a.u + b.u) / 2) * du + ((a.v + b.v) / 2) * dv) / (du * du + dv * dv);
    t += Math.max(-1, Math.min(1, step));
    if (Math.abs(step) < 1e-7) break;
  }
  return Math.max(-3.6, Math.min(3.6, t));
}

/**
 * How far inside the path of darkness, or of the ring, a place is, in Earth radii: negative outside.
 * Cheap enough to run thousands of times to draw the path.
 */
export function pathMargin(eclipse: Eclipse, lat: number, lon: number) {
  const t = closest(eclipse, lat, lon);
  const o = momentAt(eclipse, lat, lon, t);
  return Math.min(Math.abs(o.l2) - o.m, (o.altitude - HORIZON) * 0.02);
}

/** Where the middle of the shadow touches the ground at a moment, if it does. */
export function axisAt(eclipse: Eclipse, when: number) {
  const { elements: e, deltaT } = eclipse;
  const t = toHours(eclipse, when);
  const d = poly(e.d, t) * RAD;
  const x = poly(e.x, t);
  const w = 1 / Math.sqrt(1 - 0.006694385 * Math.cos(d) ** 2);
  const y = w * poly(e.y, t);
  const b = 1 - x * x - y * y;
  if (b < 0) return null;
  const b1 = w * Math.sin(d);
  const b2 = FLATTENING * w * Math.cos(d);
  const up = Math.sqrt(b);
  const phi = Math.asin(up * b1 + y * b2);
  const h = Math.atan2(x, up * b2 - y * b1) / RAD;
  const lon = h - poly(e.mu, t) + 0.00417807 * deltaT;
  return {
    when,
    lat: Math.atan(1.00336409 * Math.tan(phi)) / RAD,
    lon: ((((lon + 180) % 360) + 360) % 360) - 180,
  };
}
/** The hours around an eclipse, as moments. */
export const spanOf = (eclipse: Eclipse) => [toTime(eclipse, -3.5), toTime(eclipse, 3.5)];

/** What the sky looks like at one instant. Offsets are in Sun radii, x right and y up, zenith on top. */
export type Sky = { x: number; y: number; moon: number; cover: number; altitude: number; azimuth: number };

export function skyAt(eclipse: Eclipse, lat: number, lon: number, when: number): Sky {
  return sky(momentAt(eclipse, lat, lon, toHours(eclipse, when)), lat);
}

function sky(o: Moment, lat: number): Sky {
  const s = (o.l1 + o.l2) / 2;
  const k = (o.l1 - o.l2) / 2;
  const position = Math.atan2(o.u, o.v);
  const phi = lat * RAD;
  const parallactic = Math.atan2(
    Math.sin(o.hourAngle),
    Math.tan(phi) * Math.cos(o.declination) - Math.sin(o.declination) * Math.cos(o.hourAngle),
  );
  const z = position - parallactic;
  const m = o.m / s;
  const azimuth = Math.atan2(
    Math.sin(o.hourAngle),
    Math.cos(o.hourAngle) * Math.sin(phi) - Math.tan(o.declination) * Math.cos(phi),
  );
  return {
    x: -Math.sin(z) * m,
    y: Math.cos(z) * m,
    moon: k / s,
    cover: coverage(s, k, o.m),
    altitude: o.altitude,
    azimuth: (azimuth / RAD + 540) % 360,
  };
}

export type Local = {
  kind: 'total' | 'ring' | 'partial' | 'none';
  /** Most of the Sun covered while it is up, 0 to 1. */
  cover: number;
  /** Seconds of darkness, or of the ring. */
  dark: number;
  /** Milliseconds since 1970: first bite, darkness or ring starts, middle, it ends, last bite. */
  first: number;
  start: number;
  max: number;
  end: number;
  last: number;
  altitude: number;
  /** Degrees from north, clockwise. */
  azimuth: number;
  sky: Sky;
};

const dayStart = (eclipse: Eclipse) => Date.parse(eclipse.date + 'T00:00:00Z');
const toTime = (eclipse: Eclipse, t: number) =>
  dayStart(eclipse) + (eclipse.elements.t0 + t) * 3600e3 - eclipse.deltaT * 1000;
const toHours = (eclipse: Eclipse, when: number) =>
  (when - dayStart(eclipse) + eclipse.deltaT * 1000) / 3600e3 - eclipse.elements.t0;

export function localEclipse(eclipse: Eclipse, lat: number, lon: number): Local {
  const at = (t: number) => momentAt(eclipse, lat, lon, t);
  const mid = closest(eclipse, lat, lon);
  const o = at(mid);
  /** Walks from the middle until `inside` stops being true. */
  const edge = (inside: (m: Moment) => boolean, reach: number) => {
    let a = mid;
    let b = mid + reach;
    for (let i = 0; i < 40; i++) {
      const c = (a + b) / 2;
      if (inside(at(c))) a = c;
      else b = c;
    }
    return (a + b) / 2;
  };
  const bitten = (m: Moment) => m.m < m.l1;
  const covered = (m: Moment) => m.m < Math.abs(m.l2);
  let first = bitten(o) ? edge(bitten, -2.5) : mid;
  let last = bitten(o) ? edge(bitten, 2.5) : mid;
  let best = mid;
  let cover = bitten(o) ? sky(o, lat).cover : 0;
  if (cover && o.altitude < HORIZON) {
    // The middle happens below the horizon: keep the best moment with the Sun up, if any.
    cover = 0;
    for (let i = 0; i <= 400; i++) {
      const t = first + ((last - first) * i) / 400;
      const m = at(t);
      if (m.altitude < HORIZON) continue;
      const c = sky(m, lat).cover;
      if (c > cover) [cover, best] = [c, t];
    }
  }
  const central = covered(o) && o.altitude >= HORIZON;
  const total = central && o.l2 < 0;
  if (cover < 0.0005) cover = 0;
  if (!cover) first = last = mid;
  const start = central ? edge(covered, -0.15) : best;
  const end = central ? edge(covered, 0.15) : best;
  const seen = at(best);
  const view = sky(seen, lat);
  return {
    kind: total ? 'total' : central ? 'ring' : cover ? 'partial' : 'none',
    cover: total ? 1 : cover,
    dark: central ? (end - start) * 3600 : 0,
    first: toTime(eclipse, first),
    start: toTime(eclipse, start),
    max: toTime(eclipse, best),
    end: toTime(eclipse, end),
    last: toTime(eclipse, last),
    altitude: seen.altitude,
    azimuth: view.azimuth,
    sky: view,
  };
}

/** Whether the dark, or the ring, is on a place at that very moment. */
export function inShadow(eclipse: Eclipse, lat: number, lon: number, when: number) {
  const o = momentAt(eclipse, lat, lon, toHours(eclipse, when));
  return o.m < Math.abs(o.l2) && o.altitude > HORIZON;
}

export const isAhead = (eclipse: Eclipse, now: number) => now < dayStart(eclipse) + 86400e3 * 1.5;

/** The clocks of Argentina, Chile and Uruguay, and of the coast from Abidjan to Lagos: the ring of February 2027. */
const RING =
  /^America\/(Argentina\/|Buenos_Aires|Catamarca|Cordoba|Jujuy|Mendoza|Rosario|Santiago|Punta_Arenas|Coyhaique|Montevideo)|^Africa\/(Abidjan|Accra|Lome|Porto-Novo|Lagos)$/;
/** The next dark one, or the one people nearby are waiting for. */
export function eclipseFor(timeZone: string, now: number) {
  const ahead = ECLIPSES.filter((e) => isAhead(e, now));
  const dark = ahead.filter((e) => e.kind === 'total');
  const south = /^(Australia|Antarctica)\/|^Pacific\/(Auckland|Chatham)/.test(timeZone);
  return (
    (south && dark.find((e) => /AU/.test(e.where))) ||
    (RING.test(timeZone) && ahead.find((e) => e.date === '2027-02-06')) ||
    dark[0] ||
    ECLIPSES[ECLIPSES.length - 1]
  );
}
