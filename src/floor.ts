// The ground around you from above, turned so that the Sun is ahead.
import { HOUSE, TREE, type Around } from './around';
import { inFront, shaded } from './judge';
import type { Photos } from './photo';
import { clamp, fit, RAD, type Scene } from './scene';
import { photographed, USE } from './tiles';

let shade: HTMLCanvasElement | null = null;
/** Round lengths to measure the map by, in metres. */
const BARS = [1, 2, 5].flatMap((n) => [1, 10, 100, 1000, 10000].map((k) => n * k)).sort((a, b) => a - b);

const INKS = [0xffa8cfdf, 0xffe4f1f8, 0xffd8c08a, 0xffa8cfdf, 0xffa8cfdf, 0xffa8cfdf, 0xffa8cfdf];
let sheet: { of: Around; version: number; canvas: HTMLCanvasElement } | null = null;
/** The ground drawn from what is known of it, where no photo may be shown. */
function drawn(c: CanvasRenderingContext2D, a: Around, x: number, y: number) {
  const n = a.side;
  if (sheet?.of !== a || sheet.version !== a.version) {
    const canvas = sheet?.canvas ?? document.createElement('canvas');
    canvas.width = canvas.height = n;
    const q = canvas.getContext('2d')!;
    const img = q.createImageData(n, n);
    const px = new Uint32Array(img.data.buffer);
    for (let k = 0; k < px.length; k++) {
      const [kind, up] = [a.kind[k], a.tall[k]];
      // Lit from the top left, like any map.
      const lean = kind && k > n ? up - a.tall[k - n - 1] : 0;
      px[k] =
        kind === HOUSE
          ? lean > 1
            ? 0xffd8ecfb
            : 0xff93b4d6
          : kind === TREE
            ? lean > 0.3
              ? 0xff7cb893
              : 0xff68a57e
            : INKS[a.use[k]];
      if (!kind && a.use[k] === USE.blind && ((k % n) + ((k / n) | 0)) % 12 < 2) px[k] = 0xff93b4d6;
    }
    q.putImageData(img, 0, 0);
    sheet = { of: a, version: a.version, canvas };
  }
  const to = a.held();
  c.drawImage(sheet.canvas, to.x - x, to.y - y, to.size, to.size);
}

/** Where the spot is on the screen, and where the answer covers the map. */
export type Pin = { x: number; y: number; low: number };

export function drawFloor(
  canvas: HTMLCanvasElement,
  scene: Scene,
  photos: Photos,
  pin: Pin,
  /** Where one started, in metres. */
  from: { x: number; y: number },
  /** How much of the ground shows: it fades away further out, where the map below takes over. */
  ground: number,
) {
  const { c, w, h, r } = fit(canvas);
  const { around: a, day, x: X0, y: Y0, zoom: z, up } = scene;
  const turn = -up * RAD;
  c.clearRect(0, 0, w, h);
  c.globalAlpha = ground;
  if (ground === 1) {
    c.fillStyle = '#4d5a5c';
    c.fillRect(0, 0, w, h);
  }
  c.save();
  c.translate(pin.x, pin.y);
  c.rotate(turn);
  c.scale(z, z);
  c.imageSmoothingQuality = 'high';
  const here = a.place(X0, Y0);
  if (!ground) {
    // Nothing of it left to see.
  } else if (!photographed(here.lat, here.lon)) drawn(c, a, X0, Y0);
  else
    photos.draw(c, a, X0, Y0, Math.hypot(Math.max(pin.x, w - pin.x), Math.max(pin.y, h - pin.y)) / z, z * r);
  c.restore();

  // Where the Sun does not reach at that minute.
  const now = day.sun(scene.when);
  const far = scene.hills?.angle(now.azimuth) ?? 0;
  const down = now.altitude <= Math.max(far, 0.2);
  const px = clamp(z * 0.75, 2, 4) * (scene.busy && w > 700 ? 1.5 : 1);
  const cols = Math.ceil(w / px);
  const rows = Math.ceil(h / px);
  shade ??= document.createElement('canvas');
  if (shade.width !== cols || shade.height !== rows) [shade.width, shade.height] = [cols, rows];
  const q = shade.getContext('2d')!;
  const img = q.createImageData(cols, rows);
  const dots = new Uint32Array(img.data.buffer);
  const [cs, sn] = [Math.cos(-turn), Math.sin(-turn)];
  const slope = Math.tan(Math.max(1, now.altitude) * RAD);
  const s = Math.sin(now.azimuth * RAD);
  const n = -Math.cos(now.azimuth * RAD);
  const step = Math.max(a.res, 0.9 / z);
  const end = Math.min(400, (a.top + 8) / slope);
  const [DARK, LIT] = [
    (176 << 24) | (128 << 16) | (34 << 8) | 52,
    (62 << 24) | (92 << 16) | (205 << 8) | 255,
  ];
  for (let j = 0, p = 0; j < rows && ground; j++)
    for (let i = 0; i < cols; i++, p++) {
      const u = ((i + 0.5) * px - pin.x) / z;
      const v = ((j + 0.5) * px - pin.y) / z;
      const X = X0 + u * cs - v * sn;
      const Y = Y0 + u * sn + v * cs;
      const k = a.cell(X, Y);
      if (k < 0 || a.kind[k] === HOUSE || a.use[k] === USE.water || a.at(X, Y) !== 1) continue;
      // No promise of sunlight where the map may miss a building.
      const sure = a.use[k] !== USE.blind || a.kind[k];
      dots[p] = down || shaded(a, X, Y, s, n, slope, end, step) ? DARK : sure ? LIT : 0;
    }
  q.putImageData(img, 0, 0);
  c.imageSmoothingEnabled = true;
  c.drawImage(shade, 0, 0, cols * px, rows * px);

  // The way to the Sun, as far as the first thing standing in it.
  const { thing, hill } = inFront(a, scene.hills, day, X0, Y0, scene.when);
  const t = (now.azimuth - up) * RAD;
  const [e1, e2] = [Math.sin(t), -Math.cos(t)];
  c.globalAlpha = scene.ready ? 1 : 0;
  // A hill is further than this map goes: the line stops at its edge.
  const room = 26;
  const edge = Math.min(
    ((e1 > 0 ? w - pin.x : pin.x) - room) / Math.max(0.001, Math.abs(e1)),
    ((e2 > 0 ? pin.low - pin.y : pin.y) - room) / Math.max(0.001, Math.abs(e2)),
  );
  const stop = thing || hill ? Math.min((thing ?? hill)!.far * z, edge) : 0;
  // From far away there is no telling the two apart.
  const blocked = stop > 0 && (ground === 1 || stop > 30);
  const reach = blocked ? stop : stop ? 0 : w + h;
  const tip = [pin.x + e1 * reach, pin.y + e2 * reach] as const;
  c.lineCap = 'round';
  for (const [color, width] of [
    ['#221a3a88', 7],
    ['#ffb84d', 3.5],
  ] as const) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(pin.x, pin.y);
    c.lineTo(...tip);
    c.stroke();
  }
  c.globalAlpha = 1;
  const [INK, PAPER] = ['#221a3a', '#fff9ee'];
  if (blocked) {
    c.fillStyle = INK;
    c.strokeStyle = PAPER;
    c.lineWidth = 3;
    c.beginPath();
    c.arc(...tip, 11, 0, 7);
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(tip[0] - 4, tip[1] - 4);
    c.lineTo(tip[0] + 4, tip[1] + 4);
    c.moveTo(tip[0] + 4, tip[1] - 4);
    c.lineTo(tip[0] - 4, tip[1] + 4);
    c.stroke();
  }
  // The way back to the hotel one looked for.
  const strayed = Math.hypot(from.x - X0, from.y - Y0);
  if (strayed > 2) {
    const [e, f] = [(from.x - X0) * z, (from.y - Y0) * z];
    const to = [
      pin.x + e * Math.cos(turn) - f * Math.sin(turn),
      pin.y + e * Math.sin(turn) + f * Math.cos(turn),
    ] as const;
    c.setLineDash([0.1, 9]);
    for (const [color, width] of [
      ['#221a3acc', 7.5],
      [PAPER, 4.5],
    ] as const) {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(pin.x, pin.y);
      c.lineTo(...to);
      c.stroke();
    }
    c.setLineDash([]);
    c.fillStyle = INK;
    c.strokeStyle = PAPER;
    c.lineWidth = 3;
    c.beginPath();
    c.arc(...to, 7, 0, 7);
    c.fill();
    c.stroke();
  }
  c.fillStyle = PAPER;
  c.strokeStyle = INK;
  c.lineWidth = 4;
  c.beginPath();
  c.arc(pin.x, pin.y, 11, 0, 7);
  c.fill();
  c.stroke();

  // How far is far.
  c.font = "600 15px 'Familjen Grotesk Variable', sans-serif";
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  const bar = BARS.find((m) => m * z > 44) ?? 50000;
  const says = bar < 1000 ? `${bar} m` : `${bar / 1000} km`;
  const [ink, rim] = ground < 0.5 ? [INK, '#fff9eecc'] : [PAPER, '#221a3a99'];
  c.lineJoin = 'round';
  for (const [color, more] of [
    [rim, 4],
    [ink, 0],
  ] as const) {
    c.fillStyle = c.strokeStyle = color;
    c.lineWidth = 3 + more;
    c.beginPath();
    c.moveTo(18, 38);
    c.lineTo(18 + bar * z, 38);
    c.stroke();
    if (more) c.strokeText(says, 18, 23);
    else c.fillText(says, 18, 23);
  }
}
