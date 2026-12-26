// Makes src/data/few/<language>.json, the towns the opening needs before all the others are here: node data/few.ts
// Run it after data/bake.ts, data/said.ts or data/rooms.ts: tests/few.test.ts says when it was forgotten.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { LANGS } from '../src/lang/list.ts';
import { Atlas, type Packed, type Said } from '../src/places.ts';

const here = new URL('../src/data/', import.meta.url);
const read = (name: string) => JSON.parse(readFileSync(new URL(name, here), 'utf8'));

/** The biggest ones, those we suggest for any eclipse, and the first of each time zone: whoever comes, home is among them. */
const BIG = 1000;
export function few(code: string) {
  const p = read('places.json') as Packed;
  const said: Said['towns'] = code === 'en' ? {} : read(`said/${code}.json`).towns;
  const all = new Atlas(p, said);
  const wanted = new Set([...Array(BIG).keys()]);
  for (const file of readdirSync(here).filter((f) => /^20.*\.json$/.test(f)))
    for (const [id] of read(file).picks) wanted.add(id);
  // By every name a browser may have for it.
  for (const zone of [...p.zones, ...Intl.supportedValuesOf('timeZone')]) wanted.add(all.fromZone(zone).id);
  const biggest = new Map(all.places.toReversed().map((t) => [t.zone, t.id]));
  for (const id of biggest.values()) wanted.add(id);
  const ids = [...wanted].sort((a, b) => a - b);
  const names = p.names.split('\n');
  return {
    ids,
    zones: p.zones,
    names: ids.map((id) => names[id]).join('\n'),
    countries: ids.map((id) => all.at(id)!.country).join(''),
    lat: ids.map((id) => p.lat[id]),
    lon: ids.map((id) => p.lon[id]),
    zone: ids.map((id) => p.zone[id]),
    people: ids.map((id) => p.people[id]),
    said: Object.fromEntries(ids.filter((id) => said[id]).map((id) => [id, said[id]])),
  };
}

if (import.meta.main) {
  mkdirSync(new URL('few/', here), { recursive: true });
  for (const { code } of LANGS) {
    const made = few(code);
    writeFileSync(new URL(`few/${code}.json`, here), JSON.stringify(made));
    console.log(code, made.ids.length, 'towns');
  }
}
