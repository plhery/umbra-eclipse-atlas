import { km, turn } from './geo.ts';

export type Place = {
  id: number;
  /** In addresses, and in English. */
  name: string;
  /** On the page, in the reader's language. */
  called: string;
  lat: number;
  lon: number;
  /** ISO country code. */
  country: string;
  zone: string;
  people: number;
  /** Lower case, no accents, with other names people use. */
  search: string;
};

export type Packed = {
  /** Only in the short list: which of all the towns these are. */
  ids?: number[];
  zones: string[];
  names: string;
  countries: string;
  lat: number[];
  lon: number[];
  zone: number[];
  people: number[];
};

/** Names in another language, where they differ from the English ones: of towns by number, of places to stand by name. */
export type Said = { towns: Record<number, string>; stands: Record<string, string> };

/** One spelling for everybody: no capitals, no accents, no vowel marks. */
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\p{M}\u0640‘’'`]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase()
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');

const CLOCKS = new Map<string, { name: string; hours: string }>();
/** What this browser calls a time zone, often by its old name, and what its clock says in winter and in summer. */
function clockOf(timeZone: string) {
  const known = CLOCKS.get(timeZone);
  if (known) return known;
  const at = new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'longOffset' });
  const hours = [Date.UTC(2027, 0), Date.UTC(2027, 6)].map((t) => at.format(t)).join();
  const clock = { name: at.resolvedOptions().timeZone, hours };
  CLOCKS.set(timeZone, clock);
  return clock;
}

const CELL = 2;
const cell = (lat: number, lon: number) =>
  `${Math.floor(lat / CELL)},${Math.floor((turn(lon) + 180) / CELL)}`;

/** Every town the site knows, or the few it opens with, biggest first. */
export class Atlas {
  readonly places: Place[];
  /** Whether it knows them all: only then the nearest town is the nearest, and a name it doesn't know is unknown. */
  readonly whole: boolean;
  private numbered: Place[] = [];
  private cells = new Map<string, Place[]>();

  constructor(p: Packed, said: Said['towns'] = {}, few?: Atlas | null) {
    this.whole = !p.ids;
    this.places = p.names.split('\n').map((line, i) => {
      const id = p.ids?.[i] ?? i;
      // One and the same as before, or the page would think it is another one.
      const same = few?.at(id);
      if (same) return same;
      const [name, also = ''] = line.split('|');
      return {
        id,
        name,
        called: said[id]?.split('|')[0] || name,
        lat: p.lat[i] / 1000,
        lon: p.lon[i] / 1000,
        country: p.countries.slice(i * 2, i * 2 + 2),
        zone: p.zones[p.zone[i]],
        people: p.people[i],
        search: ` ${fold(name)} ${fold(also)}${said[id] ? ` ${fold(said[id])}` : ''}`,
      };
    });
    for (const place of this.places) {
      this.numbered[place.id] = place;
      const key = cell(place.lat, place.lon);
      const list = this.cells.get(key);
      if (list) list.push(place);
      else this.cells.set(key, [place]);
    }
  }

  /** The town of that number. */
  at(id: number): Place | undefined {
    return this.numbered[id];
  }

  /** Towns within about `degrees` of a point, biggest first within each cell. */
  around(lat: number, lon: number, degrees: number) {
    const found: Place[] = [];
    const wide = Math.min(90, degrees / Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
    for (let a = lat - degrees; a < lat + degrees + CELL; a += CELL)
      for (let o = lon - wide; o < lon + wide + CELL; o += CELL) {
        const list = this.cells.get(cell(a, o));
        if (list) found.push(...list);
      }
    return found;
  }

  nearest(lat: number, lon: number): { place: Place; km: number } {
    for (const reach of [1, 4, 12, 40, 90]) {
      let best: Place | null = null;
      let distance = Infinity;
      for (const p of this.around(lat, lon, reach)) {
        const d = km(lat, lon, p.lat, p.lon);
        if (d < distance) [best, distance] = [p, d];
      }
      if (best && distance < reach * 111) return { place: best, km: distance };
    }
    return { place: this.places[0], km: km(lat, lon, this.places[0].lat, this.places[0].lon) };
  }

  find(name: string, country?: string) {
    return this.places.find((p) => p.name === name && (!country || p.country === country));
  }

  /** The biggest town that shares the device's clock: a guess good enough to start from, with nothing to ask. */
  fromZone(zone: string) {
    const city = fold(zone.split('/').pop()!.replace(/_/g, ' '));
    let same = this.places.filter((p) => p.zone === zone);
    // Chrome still says Asia/Calcutta. And on an island without a town, one as far from Greenwich will do.
    if (!same.length && /^(?!Etc)\w+\//.test(zone)) {
      const { name, hours } = clockOf(zone);
      const area = zone.split('/')[0];
      const known = [...new Set(this.places.map((p) => p.zone))].map((z) => ({ z, ...clockOf(z) }));
      const alike = known.filter((k) => k.hours === hours);
      const by = [
        known.filter((k) => k.name === name),
        alike.filter((k) => k.z.startsWith(area)),
        alike,
      ].find((some) => some.length);
      same = this.places.filter((p) => by?.some((k) => k.z === p.zone));
    }
    return (
      same.find((p) => p.search.includes(` ${city} `)) ??
      same[0] ??
      this.places.find((p) => fold(p.name) === city) ??
      this.find('Lyon', 'FR')!
    );
  }

  search(query: string, limit = 7) {
    const words = fold(query);
    if (!words) return [];
    const exact: Place[] = [];
    const starts: Place[] = [];
    const inside: Place[] = [];
    for (const p of this.places) {
      if (p.search.includes(` ${words} `) || p.search.endsWith(` ${words}`)) exact.push(p);
      else if (p.search.startsWith(` ${words}`)) starts.push(p);
      else if (p.search.includes(` ${words}`)) inside.push(p);
    }
    return [...exact, ...starts, ...inside].slice(0, limit);
  }

  /** The city named somewhere in "colosseum rome", for when nobody knows the colosseum. */
  within(query: string) {
    const words = fold(query).split(' ');
    for (let long = Math.min(3, words.length); long; long--)
      for (let from = words.length - long; from >= 0; from--) {
        const said = words.slice(from, from + long).join(' ');
        const is = (p: Place) => {
          const name = ` ${fold(p.name)} `;
          return name === ` ${said} ` || p.search === `${name}${said}`;
        };
        // Small towns are called "Beach" or "Tower".
        const city = said.length > 2 && this.places.find((p) => p.people > 50e3 && is(p));
        if (city) return city;
      }
    return null;
  }
}

let few: Atlas | null = null;
/** The towns the opening needs, a tenth of all: data/few.ts. */
export async function loadFew(code: string) {
  const files = import.meta.glob<{ default: Packed & { said: Said['towns'] } }>('./data/few/*.json');
  const { said, ...towns } = (await files[`./data/few/${code}.json`]()).default;
  return (few = new Atlas(towns, said));
}
/** All of them: a big file on a slow line. */
export async function loadAtlas(code = 'en') {
  const said = import.meta.glob<{ default: Said }>('./data/said/*.json');
  const [towns, other] = await Promise.all([
    import('./data/places.json'),
    // In English rather than not at all.
    said[`./data/said/${code}.json`]?.().catch(() => null),
  ]);
  return new Atlas(towns.default as Packed, other?.default.towns, few);
}
