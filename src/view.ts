// What you see from there, looking towards the Sun.
import { EYE, HOUSE } from './around';
import type { Sky } from './eclipse';
import { inFront, look, type Day, type Look } from './judge';
import { clamp, cross, fit, mix, RAD, type Scene } from './scene';
import { wallHeight } from './tiles';

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const tint = (a: number[], b: number[], k: number) => a.map((v, i) => mix(v, b[i], k));
const css = (c: number[]) => `rgb(${c.map((v) => Math.round(v)).join(' ')})`;
const DAY = { top: hex('#4fa9d6'), low: hex('#cfe9ea'), hill: hex('#9db7c4') };
const NIGHT = { top: hex('#1d1747'), low: hex('#f0935a'), hill: hex('#4a3768') };
/** Close to the horizon the Sun turns everything around it orange. */
const DUSK = { top: hex('#6f9fc4'), low: hex('#ffcf96'), hill: hex('#a08fa6') };
const PAINT: Record<string, number[][]> = {
  ground: ['#d8c6a0', '#5b4a6b'].map(hex),
  road: ['#b9b4b0', '#4a4064'].map(hex),
  sea: ['#4f9fb4', '#39407c'].map(hex),
  wall: ['#fbeedb', '#7d678c'].map(hex),
  pane: ['#a9b9bf', '#574672'].map(hex),
  lamp: ['#a9b9bf', '#ffd58a'].map(hex),
  roof: ['#d9b79c', '#66527c'].map(hex),
  tree: ['#6ba256', '#2f5a5c'].map(hex),
  trunk: ['#8a6a4c', '#2f2647'].map(hex),
};
const UNDER = ['ground', 'road', 'sea', 'ground', 'ground', 'ground', 'ground'];

/** How far across the Sun the Moon has come, 0 to 1. */
const covered = ({ x, y, moon }: Sky) => clamp((1 + moon - Math.hypot(x, y)) / (2 * Math.min(1, moon)), 0, 1);

/** One Sun with its bite, drawn on its own so that the bite shows the sky behind. */
function sun(c: CanvasRenderingContext2D, px: number, py: number, r: number, s: Sky, alpha: number) {
  const size = Math.ceil(r * 2 + 4);
  const o = new OffscreenCanvas(size * 2, size * 2);
  const q = o.getContext('2d')!;
  q.scale(2, 2);
  q.fillStyle = '#ffbe4f';
  q.beginPath();
  q.arc(size / 2, size / 2, r, 0, 7);
  q.fill();
  q.globalCompositeOperation = 'destination-out';
  q.beginPath();
  q.arc(size / 2 + s.x * r, size / 2 - s.y * r, s.moon * r, 0, 7);
  q.fill();
  c.globalAlpha = alpha;
  c.drawImage(o, px - size / 2, py - size / 2, size, size);
  c.globalAlpha = 1;
}

/** Soft bumps that repeat, for leaves and sand: 64 of them across, four steps each. */
const grain = (() => {
  const raw = Float32Array.from({ length: 4096 }, (_, n) => {
    const v = Math.sin(n * 127.1 + 3) * 43758.5453;
    return v - Math.floor(v);
  });
  const at = (i: number, j: number) => raw[((j & 63) << 6) | (i & 63)];
  return Float32Array.from({ length: 65536 }, (_, n) => {
    const [u, v] = [(n & 255) / 4, (n >> 8) / 4];
    const [i, j] = [u | 0, v | 0];
    const [f, g] = [u - i, v - j].map((k) => k * k * (3 - 2 * k));
    return mix(mix(at(i, j), at(i + 1, j), f), mix(at(i, j + 1), at(i + 1, j + 1), f), g);
  });
})();
const bumps = (a: number, b: number) => grain[((Math.floor(b * 4) & 255) << 8) | (Math.floor(a * 4) & 255)];

/** One colour thinly over another, or over nothing yet. */
function over(top: number, below: number, veil: number) {
  const alpha = below >>> 24;
  if (!alpha) return ((255 * veil) << 24) | (top & 0xffffff);
  const left = alpha * (1 - veil);
  const sum = 255 * veil + left;
  const f = (s: number) =>
    Math.round((((top >> s) & 255) * 255 * veil + ((below >> s) & 255) * left) / sum) << s;
  return (Math.round(sum) << 24) | f(16) | f(8) | f(0);
}
/**
 * How much one step through a tree hides. Its height is measured from space: close by, a metre more or less
 * changes the whole view, so there it is drawn like a veil. From further away it looks the same either way.
 */
const leafy = (d: number, step: number) =>
  d > 30 ? 1 : 1 - Math.exp(-0.1 * step * Math.exp(4.8 * clamp((d - 14) / 16, 0, 1)));

let page: HTMLCanvasElement | null = null;

/** Walk out from the eye, one thin slice of the view at a time, and draw what stands there. */
function sketch(
  scene: Scene,
  w: number,
  h: number,
  q: number,
  deg: number,
  flat: number,
  aim: number,
  night: number,
) {
  const { around: a, x: X0, y: Y0 } = scene;
  page ??= document.createElement('canvas');
  const W = Math.round(w * q);
  const H = Math.round(h * q);
  if (page.width !== W || page.height !== H) [page.width, page.height] = [W, H];
  const c = page.getContext('2d')!;
  const img = c.createImageData(W, H);
  const px = new Uint32Array(img.data.buffer);
  const rise = Float32Array.from({ length: H }, (_, j) =>
    Math.tan(clamp((flat - (j + 0.5) / q) / deg, -89, 89) * RAD),
  );
  const row = (t: number) => clamp(Math.round((flat - (Math.atan(t) / RAD) * deg) * q), 0, H);
  const lit = Object.fromEntries(
    Object.entries(PAINT).map(([k, [day, dark]]) => [k, tint(day, dark, night)]),
  );
  const air = tint(DAY.low, NIGHT.hill, night);
  const ink = (color: number[], shade: number, haze: number) => {
    const f = (i: number) => clamp(mix(color[i] * shade, air[i], haze), 0, 255) | 0;
    return (255 << 24) | (f(2) << 16) | (f(1) << 8) | f(0);
  };
  const eye = a.eye(X0, Y0);
  const here = a.cell(X0, Y0);
  const roof = here >= 0 && a.kind[here] === HOUSE;
  const leaves: number[] = [];
  for (let x = 0; x < W; x++) {
    const az = (aim + ((x + 0.5) / q - w / 2) / deg) * RAD;
    const s = Math.sin(az);
    const n = -Math.cos(az);
    /** Everything below this row is taken by something closer. */
    let free = H;
    let inside = roof;
    let was = 0;
    leaves.length = 0;
    const fill = (t: number, color: number) => {
      const y = row(t);
      for (let j = y; j < free; j++) px[j * W + x] = color;
      if (y < free) free = y;
    };
    for (let d = 0.6, step = 0.4; d < 620 && free > 0; d += step) {
      step = Math.max(0.4, d * 0.011);
      let X = X0 + s * d;
      let Y = Y0 + n * d;
      let k = a.cell(X, Y);
      if (k < 0) break;
      const z = a.land(X, Y);
      const haze = clamp(d / 800, 0, 0.55);
      const full = a.between(a.solid, X, Y) > 126;
      if (!full) {
        inside = false;
        was = 0;
        fill((z - eye) / d, ink(lit[UNDER[a.use[k]]], 0.95 + 0.07 * bumps(X, Y), haze));
        if (a.trunk[k] && d < 90) fill((z + Math.min(3, a.tall[k] * 0.5) - eye) / d, ink(lit.trunk, 1, haze));
        const t = a.between(a.crown, X, Y) / 5;
        if (t > 1.2) leaves.push(d, z - eye, t, X, Y, free);
        continue;
      }
      // The very edge of the wall, not the step past it.
      let at = d;
      if (!inside) {
        let [lo, hi] = [d - step, d];
        for (let i = 0; i < 5; i++) {
          at = (lo + hi) / 2;
          if (a.between(a.solid, X0 + s * at, Y0 + n * at) > 126) hi = at;
          else lo = at;
        }
        at = Math.max(0.3, hi);
        X = X0 + s * at;
        Y = Y0 + n * at;
        k = a.cell(X, Y);
      }
      const size = wallHeight(a.roofs[k]);
      const t = (z + size - eye) / at;
      if ((t < 0.02 && size < was + 0.5) || (size <= was + 0.5 && inside)) fill(t, ink(lit.roof, 1, haze));
      else {
        const y = row(t);
        // Which face is it? Walls run one way or across.
        const e = 0.6;
        const gx = a.between(a.solid, X - e, Y) - a.between(a.solid, X + e, Y);
        const gy = a.between(a.solid, X, Y - e) - a.between(a.solid, X, Y + e);
        const m = a.kind[k] === HOUSE ? k : a.cell(X + s * 0.6, Y + n * 0.6);
        const turn = ((m < 0 ? 0 : a.run[m] + 0.5) / 64) * (Math.PI / 2);
        const [ca, sa] = [Math.cos(turn), Math.sin(turn)];
        const one = Math.abs(gx * ca + gy * sa) > Math.abs(gy * ca - gx * sa);
        const along = one ? Y * ca - X * sa : X * ca + Y * sa;
        // Darker towards the ground, so that a wall that fills the picture still has a foot and a top.
        const wall = Array.from({ length: 12 }, (_, i) =>
          ink(lit.wall, (one ? 1 : 0.86) * (0.8 + 0.02 * i), haze),
        );
        const edge = ink(lit.wall, one ? 1.08 : 0.94, haze);
        const f = along / 3 - Math.floor(along / 3);
        const pane = !scene.old && !inside && size > 2.6 && f > 0.32 && f < 0.7;
        const dim = ink(lit.pane, 1, haze);
        const dark = ink(lit.pane, 0.7, haze);
        const lamp = ink(lit.lamp, 1, haze);
        const bay = Math.floor(along / 3);
        // A door here and there says how big it all is.
        const door = pane && f > 0.36 && f < 0.66 && bumps(bay * 5.75, 9) > 0.55;
        for (let j = y; j < free; j++) {
          const up = at * rise[j] + eye - z;
          const v = up / 3.1 - Math.floor(up / 3.1);
          px[j * W + x] =
            up > size - 0.35
              ? edge
              : door && up < 2.2
                ? dark
                : pane && !(door && up < 3.1) && up < size - 0.8 && v > 0.3 && v < 0.75
                  ? bumps(bay * 7.25, Math.floor(up / 3.1) * 5.25 + 3) > 0.66
                    ? lamp
                    : dim
                  : wall[clamp((up * 1.2) | 0, 0, 11)];
        }
        if (y < free) free = y;
      }
      inside = true;
      was = Math.max(was, size);
    }
    // Leaves go over whatever is behind them, the far ones first.
    for (let i = leaves.length - 6; i >= 0; i -= 6) {
      const [d, z, size, X, Y, floor] = leaves.slice(i, i + 6);
      const haze = clamp(d / 800, 0, 0.55);
      const rough = size + (bumps((X - Y) * 2.6, (X + Y) * 2.6) - 0.5) * Math.min(1.1, size * 0.25);
      const y1 = Math.min(floor, size > 3 ? row((z + 2.1) / d) : H);
      const thick = leafy(d, Math.max(0.4, d * 0.011));
      for (let j = row((z + rough) / d); j < y1; j++) {
        const up = d * rise[j] - z;
        // Right in front of the eye the grid would show: there, leaves follow the eye too.
        const leaf = d < 5 ? bumps(x / q / 9, (rise[j] * 30) | 0) : bumps((X * 0.7 + Y) * 3.1, up * 3.1);
        // Close by, single leaves: they follow the eye rather than the grid.
        const tiny = d < 14 ? bumps(((x / q) * Math.max(d, 5)) / 26, Math.max(d, 5) * rise[j] * 9) : 0.5;
        const shade =
          0.72 +
          0.26 * clamp(up / size, 0, 1) +
          (leaf > 0.56 ? 0.13 : 0) +
          (tiny > 0.6 ? 0.12 : tiny < 0.36 ? -0.1 : 0);
        const p = j * W + x;
        const green = ink(lit.tree, shade, haze);
        px[p] = thick > 0.95 ? green : over(green, px[p], thick);
      }
    }
  }
  c.putImageData(img, 0, 0);
  return page;
}

/** How many degrees fit below the horizon and above it: the Sun near the top, but under the buttons. Behind a wall, all of the wall. */
function frame({ local }: Day, h: number, { angle, thing }: Look) {
  const wall = thing?.kind === HOUSE ? clamp((angle - local.altitude + 4) / 8, 0, 1) : 0;
  const below = thing ? mix(7, clamp(Math.atan(EYE / thing.far) / RAD + 2, 7, 15), wall) : 7;
  const above = Math.max(
    clamp(local.altitude + 22, 46, 104) - 7,
    (local.altitude + below) / (1 - 78 / Math.max(h, 200)) - below,
  );
  return { below, span: below + (wall ? clamp(angle + 12, above, 97) : above) };
}

export function drawSky(canvas: HTMLCanvasElement, scene: Scene) {
  const { c, w, h, r } = fit(canvas);
  const { day, when, hills, around } = scene;
  const now = day.sun(when);
  const { below, span } = frame(day, h, look(around, scene.x, scene.y, day.local.azimuth));
  const deg = h / span;
  const flat = h - below * deg;
  // Turned to the dark; it only follows the Sun when it would leave the picture.
  const middle = day.local.azimuth;
  const off = ((now.azimuth - middle + 540) % 360) - 180;
  const room = Math.max(10, w / 2 / deg - 9);
  const aim = middle + off - clamp(off, -room, room);
  const sx = (az: number) => w / 2 + (((az - aim + 540) % 360) - 180) * deg;
  const sy = (alt: number) => flat - alt * deg;
  const total = day.local.kind === 'total' && when >= day.local.start && when <= day.local.end;
  const dusk = clamp((11 - now.altitude) / 13, 0, 1);
  const night = total
    ? 1
    : Math.max(
        clamp((covered(now) - 0.86) * 3, 0, day.local.kind === 'total' ? 0.42 : 0.2),
        clamp(-now.altitude / 12, 0, 0.7),
      );
  const tone = (k: 'top' | 'low' | 'hill') => tint(tint(DAY[k], DUSK[k], dusk), NIGHT[k], night);
  const g = c.createLinearGradient(0, 0, 0, flat);
  g.addColorStop(0, css(tone('top')));
  g.addColorStop(total ? 0.62 : 0.5, css(tint(tint(DAY.top, DAY.low, 0.5), hex('#49306f'), night)));
  g.addColorStop(1, css(tone('low')));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);

  const R = clamp(3.1 * deg, 9, 26);
  const [mx, my] = [sx(now.azimuth), sy(now.altitude)];
  /** Every position that day, a quarter of an hour apart. */
  const track = (alpha: number) => {
    if (day.local.kind === 'none') return;
    const quarter = 900e3;
    for (
      let t = day.local.max - Math.floor((day.local.max - day.from) / quarter) * quarter;
      t < day.to;
      t += quarter
    ) {
      const s = day.sun(t);
      const gap = Math.hypot(sx(s.azimuth) - mx, sy(s.altitude) - my);
      if (gap > R * 1.1 && s.altitude > -2) sun(c, sx(s.azimuth), sy(s.altitude), R * 0.42, s, alpha);
    }
  };
  const shine = (alpha: number) => {
    const glow = c.createRadialGradient(mx, my, R * (total ? 0.9 : 0.6), mx, my, R * (total ? 3.6 : 2.6));
    if (total) {
      glow.addColorStop(0, '#fffdf4');
      glow.addColorStop(0.12, '#ffeec4cc');
      glow.addColorStop(0.45, '#ffdca044');
      glow.addColorStop(1, '#ffdca000');
    } else {
      glow.addColorStop(0, '#fff3c8aa');
      glow.addColorStop(1, '#fff3c800');
    }
    c.globalAlpha = alpha;
    c.fillStyle = glow;
    c.fillRect(mx - R * 4, my - R * 4, R * 8, R * 8);
    if (total) {
      c.fillStyle = '#120d2b';
      c.beginPath();
      c.arc(mx, my, R, 0, 7);
      c.fill();
    } else sun(c, mx, my, R, now, alpha);
    c.globalAlpha = 1;
  };
  track(total ? 0.55 : 0.75);
  shine(1);

  // Far hills, then everything in the neighbourhood, one thin slice of the view at a time.
  const skyline = (az: number) => Math.max(hills ? hills.angle(az) : 0, -1);
  c.fillStyle = css(tone('hill'));
  c.beginPath();
  c.moveTo(0, h);
  for (let x = 0; x <= w + 4; x += 4) c.lineTo(x, sy(skyline(aim + (x - w / 2) / deg)));
  c.lineTo(w, h);
  c.fill();
  const front = inFront(around, hills, day, scene.x, scene.y, when);
  // It may be taller than that: how much taller, where it matters.
  if (front.look.most > now.altitude && front.look.angle < now.altitude) {
    const wide = 26;
    const veil = c.createLinearGradient(mx - wide * deg, 0, mx + wide * deg, 0);
    const [r1, g1, b1] = tint(PAINT.wall[0], PAINT.wall[1], night).map(Math.round);
    for (const [at, alpha] of [
      [0, 0],
      [0.3, 0.6],
      [0.7, 0.6],
      [1, 0],
    ])
      veil.addColorStop(at, `rgb(${r1} ${g1} ${b1} / ${alpha})`);
    c.fillStyle = veil;
    c.beginPath();
    c.moveTo(mx - wide * deg, h);
    // Nobody measured that edge, so it is a soft one: every point is the middle of what is around it.
    const near = 7;
    const tops = Array.from({ length: 2 * (wide + near) + 1 }, (_, i) =>
      Math.max(-1, look(around, scene.x, scene.y, now.azimuth + i - wide - near).most),
    );
    for (let i = 0; i <= 2 * wide; i++) {
      const part = tops.slice(i, i + 2 * near + 1);
      c.lineTo(mx + (i - wide) * deg, sy(part.reduce((a, b) => a + b) / part.length));
    }
    c.lineTo(mx + wide * deg, h);
    c.fill();
  }
  c.drawImage(sketch(scene, w, h, scene.busy ? 1 : Math.min(r, 2), deg, flat, aim, night), 0, 0, w, h);
  // Behind something: say where it is all the same, as if one could look through.
  const { thing, hill } = front;
  if (thing || hill || now.altitude < Math.max(front.look.angle, skyline(now.azimuth)) + 2) {
    // No doubt about it: then nothing there may look like a Sun to see.
    const sure =
      (thing && front.look.least > now.altitude) || (hill && skyline(now.azimuth) - 0.3 > now.altitude);
    if (sure) track(0.16);
    else if (thing || hill) {
      track(0.22);
      shine(0.4);
    }
    c.setLineDash([5, 5]);
    c.lineWidth = 2.5;
    c.strokeStyle = '#ffce7a';
    c.beginPath();
    c.arc(mx, my, R, 0, 7);
    c.stroke();
    c.setLineDash([]);
    if (sure) cross(c, mx, my);
  }
}
