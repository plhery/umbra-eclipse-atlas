/**
 * Saves the times the Paris Observatory works out for real places, for tests/imcce.test.ts to compare ours with.
 * Usage: node data/imcce.ts. Source: OPALE - Space Service of the Paris Observatory, Open Licence 2.0.
 */
import { writeFileSync } from 'node:fs';

const PLACES: Record<string, [string, number, number][]> = {
  '2027-08-02': [
    ['Cádiz', 36.5297, -6.2926],
    ['Tarifa', 36.0143, -5.6044],
    ['Estepona', 36.4256, -5.151],
    ['Málaga', 36.7202, -4.4203],
    ['Tangier', 35.7673, -5.7998],
    ['Chefchaouen', 35.1688, -5.2636],
    ['Oran', 35.6971, -0.6308],
    ['Sfax', 34.7406, 10.7603],
    ['Siwa', 29.2041, 25.5195],
    ['Luxor', 25.6996, 32.6393],
    ['Jeddah', 21.5433, 39.1728],
    ['Mecca', 21.4266, 39.8256],
    ['Zurich', 47.3769, 8.5417],
    ['Paris', 48.8566, 2.3522],
  ],
  '2028-01-26': [
    ['Seville', 37.3891, -5.9845],
    ['Valencia', 39.4699, -0.3763],
    ['Quito', -0.2295, -78.5243],
    ['Funchal', 32.6669, -16.9241],
  ],
  '2028-07-22': [
    ['Sydney', -33.8688, 151.2093],
    ['Kununurra', -15.7783, 128.7439],
    ['Alice Springs', -23.698, 133.8807],
    ['Dunedin', -45.8788, 170.5028],
  ],
  '2030-06-01': [
    ['Athens', 37.9838, 23.7275],
    ['Istanbul', 41.0082, 28.9784],
    ['Sapporo', 43.0618, 141.3545],
  ],
  '2030-11-25': [
    ['Durban', -29.8587, 31.0218],
    ['Windhoek', -22.5609, 17.0658],
  ],
  '2034-03-20': [
    ['Lagos', 6.4541, 3.3947],
    ['Aswan', 24.0889, 32.8998],
  ],
  '2045-08-12': [
    ['Orlando', 28.5384, -81.3789],
    ['Salt Lake City', 40.7608, -111.891],
  ],
};
type Event = { date: string; Sun: { elevation: number; azimuth: number }; 'UT1-TT': number };

const all: Record<string, unknown[]> = {};
for (const [date, places] of Object.entries(PLACES)) {
  all[date] = [];
  for (const [name, lat, lon] of places) {
    const url = `https://opale.imcce.fr/api/v1/phenomena/eclipses/10/${date}?observer=${lat},${lon},0`;
    const reply = await fetch(url);
    if (!reply.ok) throw new Error(`${name}: ${reply.status}`);
    const found = (await reply.json()).response.data[0];
    const events = Object.fromEntries(
      Object.entries(found.events as Record<string, Event | null>).flatMap(([k, e]) =>
        e ? [[k, [e.date, +e.Sun.elevation.toFixed(2), +e.Sun.azimuth.toFixed(2)]]] : [],
      ),
    );
    const deltaT = -(found.events.greatest as Event)['UT1-TT'];
    all[date].push({
      name,
      lat,
      lon,
      type: found.type,
      magnitude: found.magnitude,
      cover: found.obscuration,
      deltaT,
      events,
    });
    console.log(date, name, found.type, found.duration.umbral, JSON.stringify(events));
    await new Promise((r) => setTimeout(r, 1200));
  }
}
writeFileSync(new URL('../tests/imcce.json', import.meta.url), JSON.stringify(all, null, 1) + '\n');
