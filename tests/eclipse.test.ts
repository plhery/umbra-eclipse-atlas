import { describe, expect, it } from 'vitest';
import { ECLIPSES, coverage, eclipseFor, inShadow, localEclipse, pathMargin, skyAt } from '../src/eclipse';
import reference from './reference.json';

type Row = {
  name: string;
  lat: number;
  lon: number;
  cover: number;
  dark: number;
  kind: string;
  deltaT?: number;
  contacts: Record<string, [string, number, number]>;
};

const kinds: Record<string, string> = { annular: 'ring' };

const checked = Object.entries(reference as unknown as Record<string, Row[]>).filter(([date]) =>
  ECLIPSES.some((e) => e.date === date),
);
it('has something to compare with', () => expect(checked.length).toBeGreaterThan(3));
describe.each(checked)('%s', (date, rows) => {
  it.each(rows)('matches the reference library in $name', (r) => {
    // The other library guesses the Earth's slowing down its own way: compare with its guess.
    const found = ECLIPSES.find((e) => e.date === date)!;
    const eclipse = { ...found, deltaT: r.deltaT ?? found.deltaT };
    const l = localEclipse(eclipse, r.lat, r.lon);
    // The best of it happens after sunset: only what can be seen counts.
    if (r.contacts.max?.[1] < -1) return expect(l.cover * 100).toBeLessThan(r.cover);
    expect(l.cover * 100).toBeCloseTo(r.cover, 1);
    expect(Math.abs(l.dark - r.dark)).toBeLessThan(1);
    if (!r.contacts.max) return expect(l.kind).toBe('none');
    if (r.kind) expect(l.kind).toBe(kinds[r.kind] ?? r.kind);
    const near = (a: number, b?: [string, number, number]) =>
      b && expect(Math.abs(a - Date.parse(b[0]))).toBeLessThan(2500);
    near(l.first, r.contacts.c1);
    near(l.start, r.contacts.c2);
    near(l.max, r.contacts.max);
    near(l.end, r.contacts.c3);
    near(l.last, r.contacts.c4);
    expect(Math.abs(l.altitude - r.contacts.max[1])).toBeLessThan(0.3);
    expect(Math.abs(l.azimuth - r.contacts.max[2])).toBeLessThan(0.6);
    expect(pathMargin(eclipse, r.lat, r.lon) > 0).toBe(r.dark > 0);
  });
});

it('covers all, part or none of the Sun', () => {
  expect(coverage(1, 1.05, 0)).toBe(1);
  expect(coverage(1, 0.9, 0)).toBeCloseTo(0.81);
  expect(coverage(1, 1, 2.1)).toBe(0);
});

const first = ECLIPSES.find((e) => e.date === '2027-08-02')!;

it('puts the Moon squarely on the Sun in the middle of totality', () => {
  const l = localEclipse(first, 36.4256, -5.151);
  expect(skyAt(first, 36.4256, -5.151, l.max).cover).toBe(1);
  expect(skyAt(first, 36.4256, -5.151, l.first - 60e3).cover).toBe(0);
});

it('picks the next eclipse, and the southern one down south', () => {
  const now = Date.parse('2026-12-22T00:00:00Z');
  expect(eclipseFor('Europe/Zurich', now).date).toBe('2027-08-02');
  expect(eclipseFor('Australia/Sydney', now).date).toBe('2028-07-22');
  expect(eclipseFor('Europe/Zurich', Date.parse('2027-09-01T00:00:00Z')).date).toBe('2028-07-22');
});
it('picks the ring first where it passes over, until it is over', () => {
  const now = Date.parse('2026-12-26T00:00:00Z');
  for (const zone of [
    'America/Argentina/Buenos_Aires',
    'America/Buenos_Aires',
    'America/Santiago',
    'Africa/Accra',
  ])
    expect(eclipseFor(zone, now).date).toBe('2027-02-06');
  for (const zone of ['America/Sao_Paulo', 'Africa/Algiers', 'America/New_York'])
    expect(eclipseFor(zone, now).date).toBe('2027-08-02');
  expect(eclipseFor('America/Santiago', Date.parse('2027-02-10T00:00:00Z')).date).toBe('2027-08-02');
});

it('has the shadow on a place exactly while it is dark there', () => {
  const l = localEclipse(first, 36.4256, -5.151);
  const on = (when: number) => inShadow(first, 36.4256, -5.151, when);
  expect([on(l.start - 2e3), on(l.start + 2e3), on(l.max), on(l.end - 2e3), on(l.end + 2e3)]).toEqual([
    false,
    true,
    true,
    true,
    false,
  ]);
});
