import { expect, it } from 'vitest';
import { best } from '../src/best';
import { L } from '../src/lang';

const town = (name: string, gets: string, called = name) => ({
  name: called,
  town: { name },
  gets,
  dark: / min/.test(gets),
});
const place = (name: string, gets: string) => ({ name, gets, dark: / min/.test(gets) });
const names = (hits: { name: string }[]) => hits.map((h) => h.name);

it('puts the town that was typed first, then the dark ones', () => {
  const hits = [
    town('Tarifa', '4 min 40'),
    place('Tarifa Beach', 'Stays light'),
    place('Hotel Tarifa', '4 min'),
  ];
  expect(names(best(hits, 'tarifa'))).toEqual(['Tarifa', 'Hotel Tarifa', 'Tarifa Beach']);
  expect(
    names(best([place('Sevilla Bar', '2 min'), town('Seville', 'Stays light', 'Sevilla')], 'séville')),
  ).toEqual(['Sevilla', 'Sevilla Bar']);
});
it('leaves out the other side of the world, but never the town that was typed', () => {
  const far = town('New York', L.none);
  expect(
    names(best([far, town('New Yorkshire', L.none), place('New York Pizza', '3 min')], 'new york')),
  ).toEqual(['New York', 'New York Pizza']);
  // Another one by that name does get something.
  expect(names(best([town('Valencia', L.none), town('Valencia', 'Stays light')], 'valencia'))).toEqual([
    'Valencia',
  ]);
  expect(names(best([far, town('Yorkton', L.none)], 'york'))).toEqual(['New York', 'Yorkton']);
});
