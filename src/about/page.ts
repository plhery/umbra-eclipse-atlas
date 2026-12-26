import { LANGS, type Code } from '../lang/list.ts';
import { ar } from './ar.ts';
import { de } from './de.ts';
import { en, type About } from './en.ts';
import { es } from './es.ts';
import { fr } from './fr.ts';
import { it } from './it.ts';
import { pt } from './pt.ts';

export const ABOUT: Record<Code, About> = { en, es, pt, fr, de, it, ar };

const BY = 'https://creativecommons.org/licenses/by/4.0/';
const ODBL = 'https://opendatacommons.org/licenses/odbl/1-0/';
/** Fills the [brackets] with their links, one after the other. */
const linked = (words: string, ...to: string[]) => {
  let i = 0;
  const said = words.replace(/\[(.+?)\]/g, (_, text) => `<a href="${to[i++]}">${text}</a>`);
  if (i !== to.length) throw new Error(`${to.length} links, ${i} places for them: ${words}`);
  return said;
};

/** What stands between <main> and </main>. */
export function about(code: Code, home: string) {
  const w = ABOUT[code];
  const p = (words: string, ...to: string[]) => `<p>${linked(words, ...to)}</p>`;
  const li = (words: string, ...to: string[]) => `<li>${linked(words, ...to)}</li>`;
  const colon = code === 'fr' ? '\u00a0:' : ':';
  /** Names and licences, as their owners want them written. */
  const by = (label: string, words: string, ...to: string[]) =>
    li(`${label}${colon} <bdi lang="en">${words}</bdi>`, ...to);
  const root = code === 'en' ? './' : '../';
  // Whoever comes by here keeps the language when going back to the map.
  const tongues = LANGS.map((l) =>
    l.code === code
      ? `<b>${l.name}</b>`
      : `<a href="${root}${l.path}about.html" lang="${l.tag}" onclick="try{localStorage.lang='${l.code}'}catch{}">${l.name}</a>`,
  );
  return [
    p(`[${w.back}]`, './'),
    `<h1>${w.title}</h1>`,
    `<p class="tongues">${tongues.join(' ')}</p>`,
    `<h2>${w.privacy}</h2>`,
    p(w.counted),
    p(w.fetched),
    `<h2>${w.sure}</h2>`,
    p(w.measured),
    p(w.glasses),
    `<h2>${w.sources}</h2>`,
    '<ul>',
    by(
      w.buildings,
      '© [OpenStreetMap contributors], [Overture Maps Foundation], [ODbL]',
      'https://www.openstreetmap.org/copyright',
      'https://docs.overturemaps.org/attribution/',
      ODBL,
    ),
    by(
      w.trees,
      'Meta and World Resources Institute (WRI) - 2026. Version 2 High Resolution Canopy Height Maps (CHMv2). Source imagery for CHM © 2016 Vantor. [CC BY 4.0]',
      BY,
    ),
    by(
      w.heights,
      'Google [Open Buildings 2.5D Temporal], [CC BY 4.0]',
      'https://sites.research.google/gr/open-buildings/temporal/',
      BY,
    ),
    by(w.hills, '[Terrain Tiles]', 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md'),
    by(w.photo, '[PNOA CC-BY 4.0 scne.es]', 'https://www.scne.es'),
    by(
      w.map,
      '[OpenFreeMap] © [OpenMapTiles] Data from [OpenStreetMap]',
      'https://openfreemap.org',
      'https://openmaptiles.org',
      'https://www.openstreetmap.org/copyright',
    ),
    by(w.far, '[Natural Earth]', 'https://www.naturalearthdata.com'),
    by(
      w.weather,
      'contains modified [Copernicus Climate Change Service] information, ERA5, 2006–2025',
      'https://cds.climate.copernicus.eu/datasets/reanalysis-era5-single-levels',
    ),
    by(w.tides, '[EOT20], DGFI-TUM, [CC BY 4.0]', 'https://doi.org/10.17882/79489', BY),
    by(w.towns, '[GeoNames], [CC BY 4.0]', 'https://www.geonames.org', BY),
    li(`${w.times}${colon} ${w.sums}`, 'https://eclipse.gsfc.nasa.gov', 'https://opale.imcce.fr'),
    '</ul>',
    `<h2>${w.yours}</h2>`,
    p(w.open, ODBL, `${home}/blob/main/data/COPY.md`, `${home}/tree/main/data/copies`, home),
    p(w.wrong, `${home}/issues`),
  ].join('\n      ');
}
