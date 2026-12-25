import { km, turn } from './geo.ts';

export type Place = {
  id: number;
  name: string;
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
  zones: string[];
  names: string;
  countries: string;
  lat: number[];
  lon: number[];
  zone: number[];
  people: number[];
};

export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f‘’'`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase();

const CELL = 2;
const cell = (lat: number, lon: number) =>
  `${Math.floor(lat / CELL)},${Math.floor((turn(lon) + 180) / CELL)}`;

/** Every town the site knows, biggest first. */
export class Atlas {
  readonly places: Place[];
  private cells = new Map<string, Place[]>();

  constructor(p: Packed) {
    this.places = p.names.split('\n').map((line, id) => {
      const [name, also = ''] = line.split('|');
      return {
        id,
        name,
        lat: p.lat[id] / 1000,
        lon: p.lon[id] / 1000,
        country: p.countries.slice(id * 2, id * 2 + 2),
        zone: p.zones[p.zone[id]],
        people: p.people[id],
        search: ` ${fold(name)} ${fold(also)}`,
      };
    });
    for (const place of this.places) {
      const key = cell(place.lat, place.lon);
      const list = this.cells.get(key);
      if (list) list.push(place);
      else this.cells.set(key, [place]);
    }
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
    const same = this.places.filter((p) => p.zone === zone);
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

export const loadAtlas = async () => new Atlas((await import('./data/places.json')).default as Packed);
