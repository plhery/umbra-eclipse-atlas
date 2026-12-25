import { describe, expect, it } from 'vitest';
import { ECLIPSES, localEclipse, pathMargin } from '../src/eclipse';
import imcce from './imcce.json';
import nasa from './nasa.json';

type Table = { deltaT: number; rows: [string, ...number[]][] };
type Town = {
  name: string;
  lat: number;
  lon: number;
  cover: number;
  events: Partial<Record<'P1' | 'U1' | 'greatest' | 'U4' | 'P4', [string, number, number]>>;
};
const on = (date: string) => ECLIPSES.find((e) => e.date === date)!;

describe.each(Object.entries(nasa as unknown as Record<string, Table>))(
  'NASA, %s',
  (date, { deltaT, rows }) => {
    // NASA guessed long ago how much the Earth would slow down: compare with that guess.
    const eclipse = { ...on(date), deltaT };
    it.each(rows)(
      'the middle of the path at %s',
      (time, north, northLon, south, southLon, lat, lon, height, dark) => {
        const l = localEclipse(eclipse, lat, lon);
        const late = (l.max - Date.parse(`${date}T${time}:00Z`)) / 1000;
        expect(Math.abs(((late + 43200) % 86400) - 43200)).toBeLessThan(1.5);
        expect(Math.abs(l.dark - dark)).toBeLessThan(0.3);
        expect(Math.abs(l.altitude - height)).toBeLessThan(0.6);
        // In Earth radii: NASA's edges and ours are less than a kilometre apart.
        for (const edge of [pathMargin(eclipse, north, northLon), pathMargin(eclipse, south, southLon)])
          expect(Math.abs(edge)).toBeLessThan(0.00015);
      },
    );
  },
);

describe.each(Object.entries(imcce as unknown as Record<string, Town[]>))(
  'Paris Observatory, %s',
  (date, towns) => {
    // They follow the Moon's mountains, we take it for round: that moves the edges of the dark by a few seconds.
    // Past 2035 the two guesses about the Earth's slowing down part.
    const far = +date.slice(0, 4) > 2035;
    it.each(towns)('$name', ({ lat, lon, cover, events }) => {
      const l = localEclipse(on(date), lat, lon);
      const off = (ours: number, theirs?: [string, number, number]) =>
        theirs ? Math.abs(ours - Date.parse(theirs[0] + 'Z')) / 1000 : 0;
      expect(Math.abs(l.cover * 100 - cover)).toBeLessThan(0.4);
      expect(l.dark > 0).toBe(!!events.U1);
      expect(off(l.max, events.greatest)).toBeLessThan(far ? 8 : 4);
      expect(off(l.first, events.P1)).toBeLessThan(far ? 8 : 4);
      expect(off(l.start, events.U1)).toBeLessThan(far ? 13 : 9);
      expect(off(l.end, events.U4)).toBeLessThan(far ? 13 : 9);
      expect(Math.abs(l.altitude - events.greatest![1])).toBeLessThan(0.15);
      expect(Math.abs(l.azimuth - events.greatest![2])).toBeLessThan(0.7);
    });
  },
);
