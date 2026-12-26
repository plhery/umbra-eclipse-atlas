import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ECLIPSES, pathMargin } from '../src/eclipse';
import { goodTowns, wayOut } from '../src/good';
import { centreLine, opening } from '../src/path';
import { Atlas } from '../src/places';
import type { Skies } from '../src/skies';

const read = (name: string) =>
  JSON.parse(readFileSync(new URL(`../src/data/${name}.json`, import.meta.url), 'utf8'));
const atlas = new Atlas(read('places'));
const of = (date: string) => ECLIPSES.find((e) => e.date === date)!;
const sky = (date: string): Skies => ({ clear: () => 16, picks: read(date).picks });
const from = (name: string, country: string) => atlas.find(name, country)!;

describe('the way out of the light', () => {
  const e = of('2027-08-02');
  const out = (name: string, country: string) => wayOut(e, atlas, sky(e.date), from(name, country))!;
  it('goes to the nearest town with a good while of dark', () => {
    const seville = out('Seville', 'ES');
    expect(seville.place.country).toBe('ES');
    expect(seville.far).toBeLessThan(130);
    expect(seville.dark).toBeGreaterThan(120);
  });
  it('never sends anyone where governments say not to go, unless they live there', () => {
    for (const name of ['Paris', 'Rome', 'Athens', 'Cairo'])
      expect('LY SO SD YE'.split(' ')).not.toContain(
        wayOut(
          e,
          atlas,
          sky(e.date),
          atlas.places.find((p) => p.name === name)!,
        )!.place.country,
      );
  });
  it('knows a town for every eclipse, from anywhere, and it does go dark there', () => {
    for (const eclipse of ECLIPSES)
      for (const [name, country] of [
        ['Paris', 'FR'],
        ['New York', 'US'],
        ['Tokyo', 'JP'],
      ]) {
        const g = wayOut(eclipse, atlas, sky(eclipse.date), from(name, country));
        if (!g) {
          expect(sky(eclipse.date).picks.length, eclipse.date).toBe(0);
          continue;
        }
        // The shortest of them all: 17 seconds, in 2031.
        expect(g.dark).toBeGreaterThan(Math.min(30, eclipse.longest * 0.2));
        expect(pathMargin(eclipse, g.place.lat, g.place.lon)).toBeGreaterThan(0);
      }
  });
});

it('suggests a handful of towns, near ones too, the longest dark first, not all in one country', () => {
  const e = of('2027-08-02');
  const good = goodTowns(e, atlas, sky(e.date), from('Paris', 'FR'));
  expect(good.length).toBe(10);
  expect(good.filter((g) => g.place.country === 'ES').length).toBeGreaterThan(1);
  expect(good.map((g) => g.dark)).toEqual(good.map((g) => g.dark).sort((a, b) => b - a));
  expect(good.map((g) => g.place.name)).toContain('Luxor');
  expect(new Set(good.map((g) => g.place.country)).size).toBeGreaterThan(1);
  expect(good.every((g) => g.dark > 45)).toBe(true);
});
it('leaves out the towns under clouds, unless there is nothing else', () => {
  const e = of('2028-07-22');
  const cloudy = (lat: number, lon: number) => (lon > 160 ? 4 : 14);
  const skies = { ...sky(e.date), clear: cloudy };
  const names = goodTowns(e, atlas, skies, from('Sydney', 'AU')).map((g) => g.place.country);
  expect(new Set(names)).toEqual(new Set(['AU']));
  expect(goodTowns(e, atlas, { ...skies, clear: () => 3 }, from('Sydney', 'AU')).length).toBeGreaterThan(4);
});
it('starts with a town that is on the map as it opens, wherever one lives', () => {
  for (const e of ECLIPSES.slice(0, 5)) {
    const line = centreLine(e);
    for (const zone of Intl.supportedValuesOf('timeZone')) {
      const home = atlas.fromZone(zone);
      const good = goodTowns(e, atlas, sky(e.date), home).map((g) => g.place);
      if (!good.length) continue;
      const [[west, south], [east, north]] = opening(e, line, home, atlas.places, good);
      const { lat, lon } = good[0];
      const [x, y] = [[lon - 360, lon, lon + 360].find((l) => l > west - 0.01 && l < east + 0.01), lat];
      expect([x !== undefined, y > south - 0.01, y < north + 0.01], `${e.date} from ${zone}`).toEqual([
        true,
        true,
        true,
      ]);
    }
  }
  const accra = goodTowns(of('2027-02-06'), atlas, sky('2027-02-06'), from('Accra', 'GH'));
  expect(accra[0].place.country).toMatch(/GH|CI/);
  expect(goodTowns(of('2027-08-02'), atlas, sky('2027-08-02'), from('Lisbon', 'PT'))[0].place.name).toBe(
    'Luxor',
  );
});
