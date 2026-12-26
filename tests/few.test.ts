import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { few } from '../data/few';
import { ECLIPSES } from '../src/eclipse';
import { goodTowns } from '../src/good';
import { LANGS } from '../src/lang/list';
import { Atlas } from '../src/places';
import type { Skies } from '../src/skies';

const read = (name: string) =>
  JSON.parse(readFileSync(new URL(`../src/data/${name}.json`, import.meta.url), 'utf8'));
/** As this machine calls them, and as other browsers do. */
const ZONES = [
  ...new Set([
    ...Intl.supportedValuesOf('timeZone'),
    ...'Asia/Kolkata Asia/Calcutta Asia/Kathmandu Asia/Ho_Chi_Minh Asia/Saigon Europe/Kyiv Europe/Kiev'.split(
      ' ',
    ),
    ...'America/Argentina/Buenos_Aires America/Buenos_Aires America/Nuuk America/Godthab UTC Etc/UTC'.split(
      ' ',
    ),
  ]),
];

it.each(LANGS)('$code: up to date with all the towns: if not, node data/few.ts', ({ code }) => {
  expect(read(`few/${code}`)).toEqual(few(code));
});
it.each([...LANGS])('$code: opens the same with the few as with all', ({ code }) => {
  const { said, ...towns } = read(`few/${code}`);
  const some = new Atlas(towns, said);
  const all = new Atlas(read('places'), code === 'en' ? {} : read(`said/${code}`).towns);
  expect([some.whole, all.whole]).toEqual([false, true]);
  for (const zone of ZONES) expect(some.fromZone(zone), zone).toEqual(all.fromZone(zone));
  if (code !== 'en') return;
  for (const { date, ...eclipse } of ECLIPSES) {
    const { picks } = read(date);
    const skies: Skies = { clear: (lat) => Math.round(Math.abs(lat)) % 20, picks };
    if (!picks.length) continue;
    for (const zone of ZONES) {
      const home = all.fromZone(zone);
      const names = (from: Atlas) =>
        goodTowns({ date, ...eclipse }, from, skies, home).map(({ place }) => place.id);
      expect(names(some), `${date} from ${zone}`).toEqual(names(all));
    }
  }
});
it('keeps the towns it had when the others come', () => {
  const { said, ...towns } = read('few/fr');
  const some = new Atlas(towns, said);
  const all = new Atlas(read('places'), read('said/fr').towns, some);
  expect(some.places.length).toBeLessThan(all.places.length / 10);
  for (const place of some.places) {
    expect(all.at(place.id)).toBe(place);
    expect(all.places[place.id]).toBe(place);
  }
  expect(all.find('Ronda', 'ES')?.zone).toBe('Europe/Madrid');
});
