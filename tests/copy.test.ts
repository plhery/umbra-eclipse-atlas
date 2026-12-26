// Our own copy of the map: what is in it, and what the search in it finds.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zstdCompressSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { squares } from '../data/squares';
import { along, matters, PAST } from '../server/copy';
import { apart, Names, plain } from '../server/names';
import { ECLIPSES } from '../src/eclipse';
import { housesAt, MAPPED } from '../src/mapped';
import { squareAt } from '../src/tiles';

const eclipse = ECLIPSES.find((e) => e.date === '2027-08-02')!;
const tile = (lat: number, lon: number, z: number) => {
  const p = squareAt(lat, lon, z);
  return [Math.floor(p.x), Math.floor(p.y)] as const;
};

describe('what is copied', () => {
  it('is the path and a little more', () => {
    expect(along(eclipse, 14, ...tile(25.6872, 32.6396, 14))).toBe(true); // Luxor
    expect(along(eclipse, 14, ...tile(40.4168, -3.7038, 14))).toBe(false); // Madrid
    // Málaga is inside, Granada 60 km out.
    expect(along(eclipse, 14, ...tile(36.72, -4.42, 14))).toBe(true);
    expect(along(eclipse, 14, ...tile(37.177, -3.599, 14))).toBe(false);
  });
  it('has a note in the repository, for every eclipse the site says it knows the houses of', () => {
    expect(readdirSync('data/copies').sort()).toEqual(MAPPED.map((date) => `${date}.json`));
  });
  it('and squares are made on those paths and nowhere else', () => {
    expect(matters(...tile(25.6872, 32.6396, 17))).toBe(true);
    expect(housesAt(25.6872, 32.6396)).toBe(true);
    expect(matters(...tile(51.5074, -0.1278, 17))).toBe(false); // London
    // Sydney is on the path of 2028, which has no copy: nobody else is asked instead.
    expect(matters(...tile(-33.8688, 151.2093, 17))).toBe(false);
    expect(housesAt(-33.8688, 151.2093)).toBe(false);
    expect(matters(...tile(52.52, 13.405, 17))).toBe(false); // Berlin
  });
  it('is cut out in squares that leave nothing out, not even at the ends', () => {
    const cut = new Set(squares(eclipse, 11, PAST + 3).map(([x, y]) => `${x}/${y}`));
    const asked = squares(eclipse, 13, PAST - 1);
    expect(asked.length).toBeGreaterThan(150_000);
    expect(asked.filter(([x, y]) => !cut.has(`${x >> 2}/${y >> 2}`))).toEqual([]);
  });
});

describe('spelling', () => {
  it('does not care about capitals, accents or vowel marks', () => {
    expect(plain('  Hôtel   “El-Ánsar” ')).toBe('hotel el ansar');
    expect(plain('الأُقْصُر')).toBe(plain('الاقصر'));
    expect(plain('Cádiz, Paseo del Mar 3')).toBe('cadiz paseo del mar 3');
  });
  it('counts letters', () => {
    expect(apart('luxor', 'luxor')).toBe(0);
    expect(apart('luxor', 'louxor')).toBe(1);
    expect(apart('tarfia', 'tarifa')).toBe(1);
    expect(apart('luxor', 'aswan')).toBeGreaterThan(2);
  });
});

describe('our own search', () => {
  const dir = mkdtempSync(join(tmpdir(), 'names-'));
  let names: Names;
  const spain = { city: 'Tarifa', state: 'Andalucía', 'state:en': 'Andalusia' };
  const luxor = { city: 'الأقصر', 'city:en': 'Luxor', 'city:fr': 'Louxor' };
  let id = 0;
  const place = (lat: number, lon: number, more: object) => ({
    type: 'Place',
    content: [
      {
        object_type: 'N',
        object_id: ++id,
        importance: 0.1,
        address_type: 'house',
        country_code: 'es',
        address: spain,
        centroid: [lon, lat],
        ...more,
      },
    ],
  });
  beforeAll(() => {
    const lines = [
      { type: 'NominatimDumpFile', content: { version: '0.1.0' } },
      place(36.0143, -5.6044, {
        osm_key: 'place',
        osm_value: 'town',
        address_type: 'city',
        importance: 0.5,
        name: { name: 'Tarifa' },
        address: { state: 'Andalucía', 'state:en': 'Andalusia' },
        bbox: [-5.8, 36.1, -5.5, 36],
      }),
      place(36.013, -5.605, {
        osm_key: 'highway',
        osm_value: 'residential',
        address_type: 'street',
        name: { name: 'Calle Batalla del Salado' },
      }),
      place(36.0135, -5.6052, {
        osm_key: 'building',
        osm_value: 'yes',
        housenumber: '12',
        address: { ...spain, street: 'Calle Batalla del Salado' },
      }),
      place(36.02, -5.61, {
        osm_key: 'tourism',
        osm_value: 'hotel',
        name: { name: 'Hotel Dos Mares' },
      }),
      place(36.35, -5.8, {
        osm_key: 'tourism',
        osm_value: 'hotel',
        importance: 0.3,
        name: { name: 'Hotel del Campo' },
        address: { city: 'Benalup', county: 'Comarca de Tarifa' },
      }),
      place(25.6872, 32.6396, {
        osm_key: 'place',
        osm_value: 'city',
        address_type: 'city',
        importance: 0.6,
        country_code: 'eg',
        name: { name: 'الأقصر', 'name:en': 'Luxor', 'name:fr': 'Louxor' },
        address: {},
      }),
      place(25.7, 32.64, {
        osm_key: 'highway',
        osm_value: 'residential',
        address_type: 'street',
        importance: 0.2,
        country_code: 'eg',
        name: { name: 'شارع فندق النيل' },
        address: luxor,
      }),
      place(25.71, 32.65, {
        osm_key: 'tourism',
        osm_value: 'hotel',
        importance: 0.01,
        country_code: 'eg',
        name: { name: 'فندق كليوباترا' },
        address: luxor,
      }),
      place(36.0061, -5.6088, { osm_key: 'natural', osm_value: 'beach', name: { name: 'Playa Chica' } }),
      place(36.0075, -5.608, {
        osm_key: 'highway',
        osm_value: 'residential',
        address_type: 'street',
        importance: 0.3,
        name: { name: 'Plage Tarifa' },
      }),
      // Across the strait, and important enough.
      place(35.77, -5.8, {
        osm_key: 'tourism',
        osm_value: 'hotel',
        importance: 0.2,
        country_code: 'ma',
        name: { name: 'Hotel Tarifa' },
        address: { city: 'Tanger', 'city:ar': 'طنجة' },
      }),
      place(25.695, 32.64, {
        osm_key: 'tourism',
        osm_value: 'guest_house',
        importance: 0.01,
        country_code: 'eg',
        name: { name: 'Nile Compound' },
        address: luxor,
      }),
      place(40.4168, -3.7038, { osm_key: 'tourism', osm_value: 'hotel', name: { name: 'Hotel Madrid' } }),
    ];
    const dump = join(dir, 'some.jsonl.zst');
    writeFileSync(dump, zstdCompressSync(lines.map((l) => JSON.stringify(l)).join('\n')));
    const out = join(dir, 'search.db');
    execFileSync(process.execPath, ['data/names.ts', eclipse.date, out, dump], { stdio: 'pipe' });
    names = new Names(out);
  });
  afterAll(() => rmSync(dir, { recursive: true }));
  const near = { lat: 36, lon: -5.6 };
  const first = (words: string) => names.find(words, near)[0];

  it('finds towns, hotels and doors, half typed or badly spelt', () => {
    expect(first('tarif')).toMatchObject({ name: 'Tarifa', box: [-5.8, 36.1, -5.5, 36] });
    expect(first('tarfia')?.name).toBe('Tarifa');
    expect(first('dos mares tarifa')).toMatchObject({ name: 'Hotel Dos Mares', more: 'Tarifa, Spain' });
    expect(first('Batalla del Salado 12')).toMatchObject({
      name: 'Calle Batalla del Salado 12',
      lat: 36.0135,
    });
    // The hotel, not the street called after another one.
    expect(names.find('فندق الأقصر', near, 'ar').map((f) => f.name)).toEqual([
      'Nile Compound',
      'فندق كليوباترا',
      'شارع فندق النيل',
    ]);
    // A number nobody mapped still leads to the street.
    expect(first('Batalla del Salado 99')?.name).toBe('Calle Batalla del Salado');
  });
  it('looks in the town that is named, not all over its region', () => {
    const [there, abroad, region] = ['Hotel Dos Mares', 'Hotel Tarifa', 'Hotel del Campo'];
    expect(names.find('hotel tarifa', near).map((f) => f.name)).toEqual([there, abroad, region]);
    // Not even for somebody next to the one that only carries the name.
    for (const words of ['hotel tarifa', 'tarifa hotel'])
      expect(names.find(words, { lat: 35.77, lon: -5.8 })[0].name).toBe(there);
  });
  it('knows a hotel or a beach by any word for it, whatever its own name', () => {
    for (const words of ['beach tarifa', 'plage tarifa', 'tarifa praia', 'شاطئ طريفة', 'strand tarifa'])
      expect(first(words)?.name).toBe('Playa Chica');
    for (const words of ['albergo louxor', 'hotel luxor', 'luxor hotel'])
      expect(
        names
          .find(words, near)
          .slice(0, 2)
          .map((f) => f.name),
      ).toEqual(['Nile Compound', 'فندق كليوباترا']);
  });
  it('when the map calls it a little differently', () => {
    for (const words of ['dos mares beach resort', 'hostal batalla del salado', 'grand dos mares tarifa']) {
      expect(first(words)?.name).toMatch(/Dos Mares|Batalla/);
      expect(first(words)?.loose).toBe(true);
    }
    expect(first('hotel dos mares')?.loose).toBeUndefined();
    expect(names.find('hotel nowhere', near)).toEqual([]);
  });
  it('in any language, shown in letters most people read', () => {
    for (const words of ['luxor', 'louxor', 'الأقصر', 'الاقصر', 'luxor egypt'])
      expect(first(words)?.name).toBe('Luxor');
  });
  it('in the words of whoever asks, with or without the article', () => {
    const said = (words: string, lang: string) => names.find(words, near, lang)[0];
    expect(said('luxor', 'fr')).toMatchObject({ name: 'Louxor', more: 'Égypte' });
    expect(said('luxor', 'ar')).toMatchObject({ name: 'الأقصر', more: 'مصر' });
    expect(said('اقصر', 'ar')?.name).toBe('الأقصر');
    // Nobody wrote it down in Portuguese.
    expect(said('luxor', 'pt')).toMatchObject({ name: 'Luxor', more: 'Egito' });
    expect(said('tarifa', 'pt')).toMatchObject({ name: 'Tarifa', more: 'Andalucía, Espanha' });
    expect(said('tarifa', 'en')).toMatchObject({ name: 'Tarifa', more: 'Andalusia, Spain' });
    expect(said('salado 12', 'es')).toMatchObject({
      name: 'Calle Batalla del Salado 12',
      more: 'Tarifa, España',
    });
  });
  it('leaves out what is far from the path, and says nothing when there is nothing', () => {
    expect(names.find('hotel madrid', near)).toEqual([]);
    expect(names.find('zzzz', near)).toEqual([]);
    expect(names.find(' " * ( ', near)).toEqual([]);
  });
});
