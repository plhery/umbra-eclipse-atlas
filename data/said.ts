/**
 * What towns and places to stand are called in the other languages of the site, where that is not their English name:
 *   src/data/said/<language>.json
 *
 * Usage: node data/said.ts [stands.tsv…]
 * Needs, in data/raw: cities15000.txt and cities500.txt as for data/bake.ts, labels.tsv from data/labels.ts, and
 * alternate.tsv, the lines of GeoNames' alternateNamesV2.txt in these languages about these towns (205 MB zipped, so
 * narrowed down on the server).
 * The stands come from the search files, one a line: the name, and what `place.said` has for it.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { Packed, Said } from '../src/places.ts';
import { fold } from '../src/places.ts';
import type { PackedStand } from '../src/stands.ts';

const here = new URL('.', import.meta.url);
const out = new URL('../src/data/said/', here);
mkdirSync(out, { recursive: true });
const rows = (file: URL | string) =>
  readFileSync(file, 'utf8')
    .trimEnd()
    .split('\n')
    .map((l) => l.split('\t'));
const p = JSON.parse(readFileSync(new URL('../src/data/places.json', here), 'utf8')) as Packed;
const names = p.names.split('\n').map((n) => n.split('|')[0]);

// ---- our towns by GeoNames' number
const at = new Map<string, string[][]>();
for (const file of ['cities15000.txt', 'cities500.txt'])
  for (const r of rows(new URL(`raw/${file}`, here))) {
    const key = `${Math.round(+r[4] * 1000)},${Math.round(+r[5] * 1000)},${r[8]}`;
    const some = at.get(key) ?? [];
    if (!some.some((s) => s[0] === r[0])) some.push(r);
    at.set(key, some);
  }
const town = new Map<string, number>();
const big = new Set<string>();
names.forEach((name, i) => {
  const some = at.get(`${p.lat[i]},${p.lon[i]},${p.countries.slice(i * 2, i * 2 + 2)}`) ?? [];
  const same = (r: string[]) => +(fold(r[1]) === fold(name));
  const [best] = some.sort((a, b) => same(b) - same(a) || +b[14] - +a[14]);
  if (!best) return;
  town.set(best[0], i);
  if (+best[14] > 200_000) big.add(best[0]);
});

// ---- what each language calls them
/** Where both lists have it wrong, or a name nobody uses there: "Tarifa", or "Málaga, ES" where there are others. */
const RATHER: Record<string, Record<string, string>> = JSON.parse(
  readFileSync(new URL('rather.json', here), 'utf8'),
);
const LETTERS = {
  ar: /^[\p{Script=Arabic}\p{P}\p{Zs}\p{M}]+$/u,
  other: /^[\p{Script=Latin}\p{P}\p{Zs}\p{M}\d]+$/u,
};
/** "Taizhou (Chequião)" and "Changyi, Shandong": only what stands before. And no vowel signs, as nobody writes them. */
const plain = (name: string) =>
  name
    .replace(/\s*(\(.*|[,،] .*)$/u, '')
    .replace(/[\u064b-\u0652]/g, '')
    .trim();
/** "L’Avana", "Sana’a", as in the texts around them. */
const curly = (name: string) => name.replace(/(?<=\p{L})'(?=\p{L})/gu, '’');
/** As scholars write them, not as people do: "Al-Minyā", "Ṭaḥṭā". */
const LEARNED = /[āēīōūǣǭŷġḍḏẓẕḥḫḳṇṛṣṭṯʿʾ]/i;
/** What is written there for its district or its office: "Distretto di Çankaya", "Kreisfreie Stadt Osnabrück". */
const OFFICE =
  /^(Distretto|Sottodistretto|Contea|Reggenza|Prefettura|Dipartimento|Municipio|Delegazione|Mukim|Kreisfreie Stadt|Partido|Gemeinde|Kreis|Landkreis|Distrikt?|Subdistrikt|Kota) /;
/** Italian papers write towns there as English ones do: not "Čeljabinsk", nor "Sciasciamanna". */
const foreign = (land: string, name: string) =>
  (/^(RU|UA|BY|KZ|KG|TJ|BG|XK)$/.test(land) && /[čšžćŭğ"'’]/i.test(name)) ||
  (land === 'ET' && !/^(Macallè|Adua|Axum|Gondar)$/.test(name));
/** "Ciudad de Madrid": Madrid. "bourg de Hede": Hede. What is only the district around it is not its name. */
const bare = (label: string, name: string) => {
  const own = label
    .replace(/^Ville d(e |['’])/, '')
    .replace(/^(محافظة|ولاية|بلدية|مقاطعة|منطقة|قرية|حي) /u, '');
  if (LEARNED.test(own) || OFFICE.test(own)) return name;
  if (/^\p{Ll}/u.test(own)) {
    const rest = own.replace(/^.*? (?=\p{Lu})|^.*?['’](?=\p{Lu})/u, '');
    const said = /^villa /.test(own) ? own.replace('v', 'V') : rest;
    return fold(said) === fold(name) ? said : name;
  }
  return own.endsWith(` ${name}`) &&
    /^(ciudad|cidade|ville|municipio|munic\S*pio|commune|sous-district|district|distrito|provinc\S*) d(e|el|o|a|u)$/i.test(
      own.slice(0, -name.length - 1),
    )
    ? name
    : own;
};
/** Wikidata's own names. Some numbers are on two things there, a town and its district: the one more Wikipedias have. */
const labels = new Map<string, Map<string, { known: number; said: Map<string, string> }>>();
for (const [id, item, known, lang, name] of rows(new URL('raw/labels.tsv', here))) {
  if (id.startsWith('#')) continue;
  const items = labels.get(id) ?? new Map<string, { known: number; said: Map<string, string> }>();
  const it = items.get(item) ?? { known: +known, said: new Map<string, string>() };
  it.said.set(lang, plain(name));
  labels.set(id, items.set(item, it));
}
/** Not the town but its province or its municipality. */
const WIDER = /^(ولاية|محافظة|مدينة|شعبية|بلدية|municipio|município|provincia|província|province|commune) /iu;
const alternates = rows(new URL('raw/alternate.tsv', here));
for (const lang of ['es', 'pt', 'fr', 'de', 'it', 'ar']) {
  const fits = (name?: string) => !!name && (lang === 'ar' ? LETTERS.ar : LETTERS.other).test(name);
  const called = new Map<number, [name: string, rank: number][]>();
  for (const [, id, by, name, preferred, short, slang, old, , until] of alternates) {
    if (by.split('-')[0] !== lang || slang || old || until || !fits(name) || WIDER.test(name)) continue;
    const i = town.get(id)!;
    const some = called.get(i) ?? [];
    some.push([plain(name), 4 * +!!preferred + 2 * +(by === 'pt-BR') - +!!short]);
    called.set(i, some);
  }
  const towns: Said['towns'] = {};
  for (const [id, i] of town) {
    const some = (called.get(i) ?? []).sort((a, b) => b[1] - a[1]);
    // A city that hardly any Wikipedia has is not the city: its number stands on some ruin or office there.
    const items = [...(labels.get(id)?.values() ?? [])]
      .filter((it) => it.known >= (big.has(id) ? 25 : 1))
      .sort((a, b) => b.known - a.known);
    const label = items
      .flatMap(({ said }) => (lang === 'pt' ? [said.get('pt-br'), said.get('pt')] : [said.get(lang)]))
      .find(fits);
    // GeoNames also lists names from old books: without its mark, they only help to find the town.
    const listed = some.find(([, rank]) => lang === 'ar' || rank >= 4 || !items.length)?.[0];
    const land = p.countries.slice(i * 2, i * 2 + 2);
    const told = label && lang === 'it' && foreign(land, label) ? names[i] : (label ?? listed ?? names[i]);
    const usual = bare(told, names[i]);
    const name = RATHER[lang]?.[`${names[i]}, ${land}`] ?? RATHER[lang]?.[names[i]] ?? usual;
    const known = new Set([fold(names[i]), fold(name)]);
    // The search still knows the ones we did not take.
    const others = [usual, ...some.map(([n]) => n)]
      .filter((n) => !known.has(fold(n)) && known.add(fold(n)))
      .slice(0, 3);
    if (name !== names[i] || others.length) towns[i] = curly([name, ...others].join('|'));
  }
  // ---- places to stand
  const stands: Said['stands'] = {};
  for (const file of process.argv.slice(2))
    for (const [name, said] of rows(file)) {
      const own = (JSON.parse(said) as Record<string, [string, string]>)[lang]?.[0];
      if (own && own !== name && fits(own)) stands[name] = curly(own);
    }
  for (const file of ['2027-02-06', '2027-08-02'])
    for (const [, name] of Object.values(
      JSON.parse(readFileSync(new URL(`../src/data/stands/${file}.json`, here), 'utf8')) as Record<
        string,
        PackedStand[]
      >,
    ).flat()) {
      const own = RATHER[lang]?.[name];
      if (own === name) delete stands[name];
      else if (own) stands[name] = curly(own);
    }
  writeFileSync(new URL(`${lang}.json`, out), JSON.stringify({ towns, stands } satisfies Said));
  console.log(lang, Object.keys(towns).length, 'towns', Object.keys(stands).length, 'stands');
}
