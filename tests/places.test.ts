import { expect, it } from 'vitest';
import { loadAtlas } from '../src/places';

const atlas = await loadAtlas();

it('finds towns the way people type them', () => {
  expect(atlas.search('seville')[0].name).toBe('Seville');
  expect(atlas.search('Sevilla')[0].name).toBe('Seville');
  expect(atlas.search('malaga')[0].name).toBe('Málaga');
  expect(atlas.search('köln')[0].name).toBe('Cologne');
  expect(atlas.search('new york')[0].country).toBe('US');
  expect(atlas.search('   ')).toEqual([]);
  expect(atlas.within('colosseum rome')?.name).toBe('Rome');
  expect(atlas.within('Hotel Alpha, Paris 7')?.name).toBe('Paris');
  expect(atlas.within('new york library')?.name).toBe('New York');
  expect(atlas.within('eiffel tower')).toBe(null);
  expect(atlas.within('')).toBe(null);
});
it('knows where one is', () => {
  expect(atlas.nearest(36.4256, -5.151).place.name).toBe('Estepona');
  expect(atlas.nearest(0, -150).place).toBeTruthy();
  expect(atlas.nearest(-16.8, 179.9).km).toBeLessThan(300);
});
it('starts from the clock of the device', () => {
  expect(atlas.fromZone('Europe/Zurich').name).toBe('Zurich');
  expect(atlas.fromZone('America/New_York').name).toBe('New York');
  expect(atlas.fromZone('Australia/Sydney').name).toBe('Sydney');
  // By the old names Chrome has for them.
  expect(atlas.fromZone('Asia/Calcutta').country).toBe('IN');
  expect(atlas.fromZone('Asia/Saigon').country).toBe('VN');
  expect(atlas.fromZone('Europe/Kiev').country).toBe('UA');
  // Too small for a town of ours: one with the same clock.
  expect(atlas.fromZone('Europe/Monaco').zone).toMatch(/^Europe/);
  expect(atlas.fromZone('Pacific/Tahiti').name).toBe('Honolulu');
  expect(atlas.fromZone('UTC').name).toBe('Lyon');
});
