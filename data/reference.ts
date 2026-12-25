/** Adds rows to tests/reference.json, worked out by another library. Usage: node data/reference.ts */
import { Location, TimeOfInterest } from '@astronomy-bundle/core';
import { SolarEclipse } from '@astronomy-bundle/solar-eclipse';
import { Catalogue } from '@astronomy-bundle/solar-eclipse/catalogue-full';
import { readFileSync, writeFileSync } from 'node:fs';

const PLACES: Record<string, [string, number, number][]> = {
  '1999-08-11': [
    ['Munich', 48.137, 11.575],
    ['Zurich', 47.367, 8.55],
  ],
  '2028-01-26': [
    ['Quito', -0.23, -78.525],
    ['Valencia', 39.47, -0.376],
    ['Seville', 37.389, -5.984],
    ['Paris', 48.857, 2.352],
  ],
  '2030-06-01': [
    ['Athens', 37.984, 23.728],
    ['Istanbul', 41.014, 28.95],
    ['Sapporo', 43.064, 141.347],
    ['Zurich', 47.367, 8.55],
  ],
  '2030-11-25': [
    ['Durban', -29.858, 31.029],
    ['Windhoek', -22.559, 17.083],
    ['Adelaide', -34.929, 138.599],
  ],
  '2031-11-14': [
    ['Chitre', 7.966, -80.429],
    ['Honolulu', 21.307, -157.858],
  ],
  '2034-03-20': [
    ['Lagos', 6.454, 3.395],
    ['Aswan', 24.093, 32.907],
    ['Leh', 34.165, 77.585],
  ],
  '2035-09-02': [
    ['Beijing', 39.907, 116.397],
    ['Nagano', 36.65, 138.18],
  ],
  '2045-08-12': [
    ['Orlando', 28.538, -81.379],
    ['Salt Lake City', 40.761, -111.891],
    ['Recife', -8.054, -34.881],
  ],
  '2081-09-03': [
    ['Zurich', 47.367, 8.55],
    ['Paris', 48.857, 2.352],
    ['Dubai', 25.077, 55.309],
  ],
};
const file = new URL('../tests/reference.json', import.meta.url);
const all = JSON.parse(readFileSync(file, 'utf8'));
for (const [date, places] of Object.entries(PLACES)) {
  const e = SolarEclipse.createFromBesselianElements(Catalogue.getBesselianElements(date));
  all[date] = places.map(([name, lat, lon]) => {
    const l = e.getLocalEclipse(Location.create(lat, lon, 0));
    const contacts: Record<string, [string, number, number]> = {};
    const times = l.getContactTimes();
    for (const [k, toi] of Object.entries(times ?? {}) as [string, TimeOfInterest | null][]) {
      if (!toi) continue;
      const h = l.getCircumstances(toi).getApparentTopocentricHorizontalCoordinates();
      contacts[k] = [toi.getDate().toISOString(), +h.altitude.toFixed(1), +h.azimuth.toFixed(1)];
    }
    return {
      name,
      lat,
      lon,
      kind: l.getType(),
      cover: +(l.getMaxObscuration() * 100).toFixed(2),
      dark: +l.getCentralDuration().toFixed(1),
      deltaT: +(times?.max.getDeltaT() ?? 0).toFixed(2),
      contacts,
    };
  });
}
writeFileSync(file, JSON.stringify(all, null, 1));
