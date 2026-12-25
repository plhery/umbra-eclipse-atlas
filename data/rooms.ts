/**
 * How many places to sleep OpenStreetMap knows in and around every suggested town, written next to its score:
 * a town with two hundred hotels is a better idea than one with three.
 *
 *   node data/rooms.ts     (after data/bake.ts, which writes the scores)
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ECLIPSES } from '../src/eclipse.ts';
import { Atlas } from '../src/places.ts';
import { overpass } from './overpass.ts';

const data = `${import.meta.dirname}/../src/data/`;
const kept = `${import.meta.dirname}/raw/rooms.json`;
const read = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
const atlas = new Atlas(read(`${data}places.json`));
const rooms: Record<string, number> = existsSync(kept) ? read(kept) : {};

const files = ECLIPSES.map((e) => `${data}${e.date}.json`);
const all = [...new Set(files.flatMap((f) => (read(f).picks as number[][]).map(([id]) => id)))];
const todo = all.filter((id) => rooms[id] === undefined);
console.log(all.length, 'towns,', todo.length, 'to ask');
for (let i = 0; i < todo.length; i += 12) {
  const some = todo.slice(i, i + 12);
  const got = await overpass<{ tags: { total: string } }>(
    some
      .map((id) => {
        const { lat, lon } = atlas.places[id];
        return `nwr(around:7000,${lat},${lon})[tourism~"^(hotel|hostel|guest_house|apartment|motel|camp_site|chalet)$"];out count;`;
      })
      .join(''),
    (all) => all.length === some.length,
  );
  some.forEach((id, k) => (rooms[id] = +got[k].tags.total));
  writeFileSync(kept, JSON.stringify(rooms));
  console.log(some.map((id) => `${atlas.places[id].name} ${rooms[id]}`).join(', '));
  await new Promise((next) => setTimeout(next, 3000));
}
for (const f of files) {
  const file = read(f);
  file.picks = (file.picks as number[][]).map(([id, score]) => [id, score, rooms[id]]);
  writeFileSync(f, JSON.stringify(file));
}
