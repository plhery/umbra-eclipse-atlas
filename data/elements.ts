/**
 * Writes what the site knows about eclipses:
 *   src/data/coming.json   the ones to travel for, 2027 to 2050: dark or ring, crossing land
 *   src/data/all.json      every solar eclipse from 1900 to 2200, to list what one place gets
 *
 * Source: NASA's Five Millennium Canon, as packaged by @astronomy-bundle/solar-eclipse (MIT).
 * Usage: node data/elements.ts
 */
import { SolarEclipse } from '@astronomy-bundle/solar-eclipse';
import { Catalogue } from '@astronomy-bundle/solar-eclipse/catalogue-full';
import { writeFileSync } from 'node:fs';

/** Where the good part of each path is, in a few words. The keys decide which eclipses are offered. */
const WHERE: Record<string, string> = {
  '2027-02-06': 'Patagonia, Ivory Coast',
  '2027-08-02': 'Spain, Morocco, Egypt',
  '2028-01-26': 'Ecuador, Brazil, Spain',
  '2028-07-22': 'Australia, New Zealand',
  '2030-06-01': 'Greece, Turkey, Japan',
  '2030-11-25': 'Namibia, South Africa, Australia',
  '2031-05-21': 'Tanzania, India, Malaysia',
  '2031-11-14': 'Panama',
  '2033-03-30': 'Alaska',
  '2034-03-20': 'Nigeria, Egypt, Iran, India',
  '2034-09-12': 'Chile, Bolivia, Brazil',
  '2035-03-09': 'New Zealand',
  '2035-09-02': 'China, Japan',
  '2037-07-13': 'Australia, New Zealand',
  '2038-01-05': 'Caribbean, West Africa',
  '2038-07-02': 'Colombia, Canary Islands, Morocco',
  '2038-12-26': 'Australia, New Zealand',
  '2039-06-21': 'Alaska, Norway, Finland',
  '2041-04-30': 'Angola, Uganda, Kenya',
  '2041-10-25': 'Japan',
  '2042-04-20': 'Malaysia, Philippines',
  '2042-10-14': 'Thailand, Australia, New Zealand',
  '2044-08-23': 'Canada, Montana',
  '2045-02-16': 'New Zealand',
  '2045-08-12': 'United States, Brazil',
  '2046-02-05': 'Papua, Hawaii, California',
  '2046-08-02': 'Brazil, Angola, South Africa',
  '2048-06-11': 'United States, Iceland, Norway',
  '2048-12-05': 'Chile, Namibia, Botswana',
  '2049-05-31': 'Peru, Brazil, Senegal',
  '2049-11-25': 'Saudi Arabia, Indonesia',
};

const digits = (v: number, k: number) => Math.round(v * k) / k;
const elements = (date: string) => {
  const e = Catalogue.getBesselianElements(date) as unknown as Record<string, number[]> & {
    t0Hours: number;
    tanF1: number;
    tanF2: number;
  };
  const fine = (c: number[], n = c.length) => c.slice(0, n).map((v) => digits(v, 1e8));
  return [
    e.t0Hours,
    fine(e.x),
    fine(e.y),
    fine(e.d, 3),
    fine(e.mu, 2),
    fine(e.l1),
    fine(e.l2),
    digits(e.tanF1, 1e8),
    digits(e.tanF2, 1e8),
  ];
};
const about = (date: string) =>
  SolarEclipse.createFromBesselianElements(Catalogue.getBesselianElements(date));

const out = new URL('../src/data/', import.meta.url);
const coming = Object.entries(WHERE).map(([date, where]) => {
  const e = about(date);
  const top = e.getLocationOfGreatestEclipse();
  return {
    date,
    where,
    kind: e.getType() === 'annular' ? 'ring' : 'total',
    saros: e.getSaros(),
    gamma: digits(e.getGamma(), 1e4),
    size: digits(e.getMaxMagnitude(), 1e4),
    longest: Math.round(e.getMaxCentralDuration()),
    width: Math.round(e.getUmbraPathWidth() / 1000),
    top: [digits(top.lat, 100), digits(top.lon, 100)],
    elements: elements(date),
  };
});
writeFileSync(new URL('coming.json', out), JSON.stringify(coming));
const all = Catalogue.getAvailableEclipseDates('1900-01-01', '2200-12-31').map((date: string) => [
  date,
  { total: 't', annular: 'r', hybrid: 'h', partial: 'p' }[about(date).getType() as string],
  elements(date),
]);
writeFileSync(new URL('all.json', out), JSON.stringify(all));
console.log('coming', coming.length, 'all', all.length);
