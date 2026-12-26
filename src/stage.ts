import { Around } from './around';
import { Chart, widest } from './chart';
import type { Coming } from './eclipse';
import { drawFloor, type Pin } from './floor';
import { km } from './geo';
import { wayOut, type Good } from './good';
import { loadGround } from './ground';
import { dayAt, Hills, judge, look, nearest, outside, REACH, type Day } from './judge';
import { housesAt } from './mapped';
import { centreLine, toTheDark, type Step } from './path';
import { Photos } from './photo';
import type { Atlas, Place } from './places';
import { clamp, fit, mix, RAD, type Scene } from './scene';
import type { Skies } from './skies';
import { ancient, standNear } from './stands';
import { loadTides, type Tides } from './tides';
import { drawSky } from './view';
import { say, type Known, type Said } from './words';

export type Parts = {
  sky: HTMLCanvasElement;
  floor: HTMLCanvasElement;
  track: HTMLCanvasElement;
  sheet: HTMLElement;
  /** Holds the map for when one looks further out. */
  chart: HTMLElement;
  /** Turns with the map. */
  compass: HTMLElement;
};
export type Told = Said & {
  /** Metres to the nearest clear spot; null when there is none around. */
  step: number | null;
  lat: number;
  lon: number;
  /** The nearest town, and how far one has come from where one started, in metres. */
  town: Place;
  strayed: number;
  day: Day;
  out: Good | null;
  stand: Awaited<ReturnType<typeof standNear>>;
  /** Whether there is nothing here to move around for: no dark, or no map of what may hide it. */
  bare: boolean;
  /** Whether it is the map that shows, not the ground. */
  far: boolean;
  /** Whether north is up, and not the Sun. */
  north: boolean;
  /** Whether the answer waits because of a crowd. */
  busy: boolean;
};

/** Who wants north up on one spot wants it on the next. */
let north = false;

/** One spot on Earth: what stands around it, the Sun that day, and hands to move about. */
export class Stage {
  private around: Around;
  private hills: Hills | null = null;
  private day: Day;
  private town: Place;
  private bare = false;
  private photos = new Photos(() => this.draw());
  private x: number;
  private y: number;
  private readonly from: { x: number; y: number };
  private zoom = 3.4;
  /** 0 with the Sun up on the map, 1 with north up. */
  private lean = +north;
  private turning = 0;
  private readonly chart: Chart;
  when: number;
  private line: Step[];
  private away = 0;
  private dayFrom = { x: NaN, y: NaN };
  private exit: ReturnType<typeof nearest> | undefined;
  private lookedAt = 0;
  /** The nearest good place, for when there is no clear spot within a walk. */
  private stand: Told['stand'] = null;
  private fingers = new Map<number, [number, number]>();
  private moved = 0;
  private flight = 0;
  private flying = 0;
  private asked = 0;
  private rest = 0;
  private think = 0;
  private gone = new AbortController();
  /** Still on the dot of a hotel, which is often its roof, or of a beach, which is often the sea. */
  private snap: boolean;
  private old = false;
  /** Whether the sea is in on the beach here. */
  private tides: Tides | null = null;
  private light = true;
  /** Undefined until they arrive, null when they never will. */
  private skies: Skies | null | undefined;
  /** Where to go instead when it does not go dark here. Undefined until the weather is known. */
  private out: Good | null | undefined;

  constructor(
    private readonly parts: Parts,
    private readonly eclipse: Coming,
    private readonly atlas: Atlas,
    at: { lat: number; lon: number; snap?: boolean },
    private readonly tell: (told: Told) => void,
    private readonly tick: (when: number) => void,
  ) {
    this.line = centreLine(eclipse);
    this.chart = new Chart(parts.chart, eclipse, () => this.draw());
    this.around = new Around(at.lat, at.lon, () => this.draw());
    ({ x: this.x, y: this.y } = this.around.metres(at.lat, at.lon));
    this.from = { x: this.x, y: this.y };
    this.snap = !!at.snap;
    this.day = dayAt(eclipse, at.lat, at.lon);
    this.bare = !this.day.local.dark || !housesAt(at.lat, at.lon);
    this.town = atlas.nearest(at.lat, at.lon).place;
    this.when = this.day.local.max;
    this.hands();
    this.draw();
    ancient(eclipse, at.lat, at.lon).then(
      (old) => {
        this.old = old;
        if (old) this.draw();
      },
      () => {},
    );
    loadTides(eclipse.date).then(
      (tides) => {
        this.tides = tides;
        this.draw();
      },
      () => {},
    );
  }

  destroy() {
    this.gone.abort();
    this.chart.destroy();
    cancelAnimationFrame(this.turning);
    cancelAnimationFrame(this.asked);
    cancelAnimationFrame(this.flight);
    clearTimeout(this.rest);
    clearTimeout(this.think);
  }

  /** The weather arrives a little later than the rest. */
  setSkies(skies: Skies | null) {
    this.skies = skies;
    this.leave();
    this.draw();
  }
  private leave() {
    const { lat, lon } = this.around.place(this.x, this.y);
    this.out =
      this.skies === undefined
        ? undefined
        : this.day.local.dark
          ? null
          : wayOut(this.eclipse, this.atlas, this.skies, { lat, lon });
  }
  setWhen(when: number) {
    const { max } = this.day.local;
    // The minutes that matter are easy to miss: they pull a little.
    this.when = Math.abs(when - max) < 170e3 ? max : when;
    this.draw();
  }
  /** To the nearest clear spot. */
  move() {
    if (this.exit === undefined || this.lookedAt !== this.around.version) this.look();
    if (!this.exit) return;
    const { x, y } = this.exit;
    // Far enough out to see where one came from.
    const { x: middle, y: top } = this.pin();
    const far = Math.hypot(x - this.from.x, y - this.from.y);
    this.fly(x, y, 650, clamp((Math.min(middle, top) - 24) / far, this.brim(), this.zoom));
  }
  private look() {
    this.lookedAt = this.around.version;
    this.exit = nearest(this.around, this.hills, this.day, this.x, this.y);
    if (this.exit) return;
    const { lat, lon } = this.around.place(this.x, this.y);
    standNear(this.eclipse, lat, lon).then(
      (stand) => {
        this.stand = stand;
        this.draw();
      },
      () => {},
    );
  }

  draw() {
    if (this.asked || this.gone.signal.aborted) return;
    this.asked = requestAnimationFrame(() => {
      this.asked = 0;
      this.now();
    });
  }

  /** The hills change slowly: once every few kilometres is enough. */
  private climbs() {
    const { lat, lon } = this.around.place(this.x, this.y);
    if (this.wanted && km(lat, lon, this.wanted.lat, this.wanted.lon) <= 5) return;
    this.climb({ lat, lon });
    this.leave();
  }
  /** So do the day and the town, every few hundred metres. */
  private settle() {
    const { x, y } = this;
    if (Math.hypot(x - this.dayFrom.x, y - this.dayFrom.y) < 150) return;
    this.dayFrom = { x, y };
    const { lat, lon } = this.around.place(x, y);
    const middle = this.when === this.day.local.max;
    this.day = dayAt(this.eclipse, lat, lon);
    this.bare = !this.day.local.dark || !housesAt(lat, lon);
    this.when = middle ? this.day.local.max : clamp(this.when, this.day.from, this.day.to);
    this.town = this.atlas.nearest(lat, lon).place;
    this.away = this.day.local.dark ? 0 : toTheDark(this.eclipse, this.line, lat, lon).far;
    if (!!this.out === !!this.day.local.dark) this.leave();
  }
  /** Fetches the hills around. Until they are here there is no answer. */
  private climb(from: { lat: number; lon: number }, again = 1) {
    this.wanted = from;
    this.hills = null;
    this.lost = false;
    const mine = () => !this.gone.signal.aborted && this.wanted === from;
    loadGround(from.lat, from.lon).then(
      (g) => {
        if (!mine()) return;
        this.hills = new Hills(g);
        this.exit = undefined;
        this.draw();
      },
      () => {
        if (!mine()) return;
        if (again) return void setTimeout(() => mine() && this.climb(from, again - 1), 1500);
        this.lost = true;
        this.draw();
      },
    );
  }
  private lost = false;
  private wanted: { lat: number; lon: number } | null = null;

  private now() {
    const { around, parts } = this;
    this.zoom = Math.max(this.zoom, this.least());
    const brim = this.brim();
    const busy = this.fingers.size > 0 || performance.now() < this.flying;
    // On the way across town: what stands there is asked for on arrival.
    const roaming = busy && (this.zoom < brim || this.crossing) && !around.holds(this.x, this.y);
    if (!roaming) around.follow(this.x, this.y, this.day.local.azimuth, this.bare);
    if (this.snap && around.at(this.x, this.y) === 1) {
      const moved = this.x !== this.from.x || this.y !== this.from.y;
      const to = moved ? this : outside(around, this.x, this.y);
      this.snap = !to;
      if (to && !moved) ({ x: this.x, y: this.y } = Object.assign(this.from, to));
    }
    this.settle();
    if (!roaming) this.climbs();
    const { lat, lon } = around.place(this.x, this.y);
    this.hills?.from(lat, lon);
    const pin = this.pin();
    const { hills, day, x, y, zoom, when } = this;
    const up = this.up();
    const { local } = this.day;
    const reach = Math.min(REACH, 60 / Math.tan(Math.max(3, local.altitude) * RAD) + 25);
    const near = around.known(this.x, this.y, local.azimuth, reach);
    // Still in the sea, and the beach has yet to arrive.
    const early = this.snap && around.at(this.x, this.y) === 1;
    const came: Known = roaming
      ? 'soon'
      : this.lost
        ? 'no'
        : !early && (this.hills || near === 'no')
          ? near
          : 'soon';
    const ready = came !== 'soon';
    this.photos.wanted ||= ready || busy || around.queue;
    const known =
      came === 'soon' && around.queue ? 'queue' : came === 'yes' && local.dark && this.bare ? 'hills' : came;
    const scene: Scene = { around, hills, day, x, y, zoom, up, when, busy, old: this.old, ready };
    const answer = judge(around, this.hills, this.day, this.x, this.y);
    const until = this.track(ready);
    // Where it stays light, one spot is as good as the next: start where there is a Sun to look at.
    if (!local.dark && this.light && known === 'yes') {
      this.light = false;
      const seen = answer.sight === 'clear' && answer.on === 'ground';
      const to = seen ? null : nearest(around, hills, day, x, y);
      if (to) {
        [this.x, this.y] = [this.from.x, this.from.y] = [to.x, to.y];
        return this.draw();
      }
    }
    if (zoom < brim * 1.5) this.chart.fetch();
    const ground = this.chart.ready ? clamp((zoom / brim - 0.35) / 0.5, 0, 1) : 1;
    const told = say(
      local,
      this.eclipse,
      answer,
      known,
      this.town.zone,
      this.away,
      this.skies?.clear(lat, lon) ?? null,
      until,
      this.out,
      this.exit?.r,
      this.exit === null ? this.stand : null,
      this.tides?.(lat, lon),
    );
    if (told.act !== 'move' && told.act !== 'stand') this.exit = undefined;
    if (
      (told.act === 'move' || told.act === 'stand') &&
      (this.exit === undefined || this.lookedAt !== around.version)
    ) {
      clearTimeout(this.think);
      this.think = window.setTimeout(() => {
        this.look();
        this.draw();
      }, 90);
    }
    // On its way to a spot, what it passes over is no answer.
    const gliding = busy && !this.fingers.size;
    if (!gliding)
      this.tell({
        ...told,
        // Nowhere to walk to: back to the map if it is hopeless, or worth a look if it is not.
        act:
          told.act === 'move' && this.exit === null ? (answer.sight === 'hidden' ? 'map' : 'sure') : told.act,
        step: this.exit?.r ?? null,
        lat,
        lon,
        town: this.town,
        strayed: Math.hypot(this.x - this.from.x, this.y - this.from.y),
        day: this.day,
        out: this.out ?? null,
        stand: this.stand,
        bare: this.bare,
        far: ground < 0.5,
        north,
        busy: known === 'queue' && told.act === 'wait',
      });
    this.tick(this.when);
    // Until there is something to see there, the last view stays.
    if (!roaming) drawSky(parts.sky, scene);
    parts.compass.style.setProperty('--north', `${-up}deg`);
    parts.compass.style.setProperty('--ray', `${local.azimuth - up}deg`);
    if (!this.bare) {
      if (zoom < brim) this.chart.show(lat, lon, zoom, up, pin);
      drawFloor(parts.floor, scene, this.photos, pin, this.from, ground);
    }
    clearTimeout(this.rest);
    if (busy) this.rest = window.setTimeout(() => this.draw(), 160);
  }

  /** Minute by minute, when the Sun is out of sight from here. Returns when it comes out, if it starts hidden. */
  private track(ready: boolean) {
    const { c, w, h } = fit(this.parts.track);
    const { day, around } = this;
    c.fillStyle = ready ? '#ffb84d' : '#6d628c';
    c.fillRect(0, 0, w, h);
    if (day.local.kind === 'none' || !ready) return null;
    const n = 90;
    let first = -1;
    for (let i = 0; i < n; i++) {
      const s = day.sun(mix(day.from, day.to, (i + 0.5) / n));
      const high = Math.max(look(around, this.x, this.y, s.azimuth).angle, this.hills?.angle(s.azimuth) ?? 0);
      if (s.altitude > high) {
        if (first < 0) first = i;
      } else {
        c.fillStyle = '#6a57b8';
        c.fillRect((i / n) * w, 0, w / n + 1, h);
      }
    }
    const at = ((day.local.max - day.from) / (day.to - day.from)) * w;
    c.fillStyle = '#fff9ee';
    c.fillRect(at - 1.5, 0, 3, h);
    return first > 3 ? mix(day.from, day.to, first / n) : null;
  }

  /** With the Sun ahead there is more to see in front than behind. */
  private pin(): Pin {
    const { floor, sheet } = this.parts;
    // Never moves under a finger, however many lines the answer has meanwhile.
    if (!this.fingers.size) this.low = floor.clientHeight - (innerWidth < 760 ? sheet.offsetHeight : 0);
    const { low } = this;
    return { x: floor.clientWidth / 2, y: Math.max(40, low * mix(0.66, 0.55, this.lean)), low };
  }
  private low = 0;
  /** As far out as the ground held around here fills the screen. */
  private brim() {
    const { floor } = this.parts;
    const [w, h] = [floor.clientWidth / 2, this.pin().y];
    return clamp(Math.max(w, h) / this.around.size, 0.7, 6);
  }
  /** Further out there is the map, as long as there is a line to fetch it. */
  private least() {
    return navigator.onLine === false && !this.chart.ready
      ? this.brim()
      : widest(this.around.place(this.x, this.y).lat);
  }
  /** What is up on the map: the Sun, north, or on the short way from one to the other. */
  private up() {
    const a = this.day.local.azimuth;
    return (a > 180 ? a - 360 : a) * (1 - this.lean);
  }

  /** Whether one started from further out than the ground around here. */
  private crossing = false;
  private fly(x: number, y: number, ms = 650, zoom = this.zoom) {
    cancelAnimationFrame(this.flight);
    const from = { x: this.x, y: this.y, zoom: this.zoom };
    const stays = x === from.x && y === from.y;
    const t0 = performance.now();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) ms = 1;
    this.flying = t0 + ms - 1;
    this.crossing = from.zoom < this.brim();
    const go = (t: number) => {
      const k = clamp((t - t0) / ms, 0, 1);
      const e = k * k * (3 - 2 * k);
      this.zoom = from.zoom * (zoom / from.zoom) ** e;
      // Closing in at an even pace on the screen, however far in or out one goes meanwhile.
      const left = ((1 - e) * from.zoom) / this.zoom;
      if (!stays) {
        this.x = x - (x - from.x) * left;
        this.y = y - (y - from.y) * left;
        this.exit = undefined;
      }
      this.draw();
      if (k < 1) this.flight = requestAnimationFrame(go);
      else this.crossing = false;
    };
    this.flight = requestAnimationFrame(go);
  }
  /** North up, or the Sun again. */
  turn() {
    north = !north;
    cancelAnimationFrame(this.turning);
    const [from, to, t0] = [this.lean, +north, performance.now()];
    const ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 450;
    const go = (t: number) => {
      const k = clamp((t - t0) / ms, 0, 1);
      this.lean = mix(from, to, k * k * (3 - 2 * k));
      this.draw();
      if (k < 1) this.turning = requestAnimationFrame(go);
    };
    this.turning = requestAnimationFrame(go);
  }
  /** One step closer, or further out. */
  nearer(closer: boolean) {
    this.fly(this.x, this.y, 260, clamp(this.zoom * (closer ? 2.2 : 1 / 2.2), this.least(), 14));
  }
  /** Pixels on the screen to metres on the ground, whichever way it is turned. */
  private ground(dx: number, dy: number) {
    const a = this.up() * RAD;
    const [u, v] = [dx / this.zoom, dy / this.zoom];
    return { x: u * Math.cos(a) - v * Math.sin(a), y: u * Math.sin(a) + v * Math.cos(a) };
  }
  private slide(dx: number, dy: number) {
    const by = this.ground(dx, dy);
    this.x -= by.x;
    this.y -= by.y;
    this.exit = undefined;
    this.draw();
  }
  private zoomBy(f: number) {
    this.zoom = clamp(this.zoom * f, this.least(), 14);
    this.draw();
  }

  private hands() {
    const el = this.parts.floor;
    const { signal } = this.gone;
    el.addEventListener(
      'pointerdown',
      (e) => {
        cancelAnimationFrame(this.flight);
        this.light = false;
        el.setPointerCapture(e.pointerId);
        this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
        this.moved = this.fingers.size > 1 ? 99 : 0;
      },
      { signal },
    );
    el.addEventListener(
      'pointermove',
      (e) => {
        const was = this.fingers.get(e.pointerId);
        if (!was) return;
        this.moved += Math.hypot(e.clientX - was[0], e.clientY - was[1]);
        const other = [...this.fingers].find(([id]) => id !== e.pointerId)?.[1];
        if (other) {
          const d0 = Math.hypot(was[0] - other[0], was[1] - other[1]);
          const d1 = Math.hypot(e.clientX - other[0], e.clientY - other[1]);
          if (d0 > 20) this.zoomBy(d1 / d0);
        } else if (this.moved > 4) this.slide(e.clientX - was[0], e.clientY - was[1]);
        this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
      },
      { signal },
    );
    el.addEventListener('pointercancel', (e) => this.fingers.delete(e.pointerId), { signal });
    el.addEventListener(
      'pointerup',
      (e) => {
        this.fingers.delete(e.pointerId);
        this.draw();
        if (this.moved > 6) return;
        const pin = this.pin();
        const box = el.getBoundingClientRect();
        const by = this.ground(e.clientX - box.left - pin.x, e.clientY - box.top - pin.y);
        // Pointed out from afar: down to it, to see where that is.
        const afar = this.zoom < this.brim();
        this.fly(
          this.x + by.x,
          this.y + by.y,
          afar ? 900 : 350,
          afar ? Math.max(1.6, this.brim()) : this.zoom,
        );
      },
      { signal },
    );
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)));
      },
      { passive: false, signal },
    );
    el.addEventListener(
      'keydown',
      (e) => {
        const by = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [1, 0], ArrowRight: [-1, 0] }[e.key];
        if (by) {
          e.preventDefault();
          this.slide(by[0] * this.zoom, by[1] * this.zoom);
        } else if ('+=-'.includes(e.key)) this.zoomBy(e.key === '-' ? 0.8 : 1.25);
      },
      { signal },
    );
    addEventListener('resize', () => this.draw(), { signal });
    // The line is back: what it cost comes after all.
    addEventListener(
      'online',
      () => {
        this.around.again();
        this.photos.again();
        if (this.lost) this.climb(this.wanted!);
        this.draw();
      },
      { signal },
    );
  }
}
