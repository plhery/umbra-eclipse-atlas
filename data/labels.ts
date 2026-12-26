/**
 * What Wikidata calls our towns in other languages: data/raw/labels.tsv, for data/said.ts. Each line: GeoNames' number,
 * Wikidata's, in how many Wikipedias that is, the language, the name.
 * Usage: node data/labels.ts <a list of GeoNames numbers, one a line>
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const out = new URL('raw/labels.tsv', import.meta.url);
const LANGS = ['es', 'pt', 'pt-br', 'fr', 'ar', 'de', 'it'];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const had = existsSync(out) ? readFileSync(out, 'utf8').split('\n') : [];
/** Goes on where it stopped: every batch ends with a line of its own. */
const done = new Set(had.filter((l) => l.startsWith('#')).map((l) => l.slice(1)));
const ids = readFileSync(process.argv[2], 'utf8').trim().split('\n');
const MANY = 300;
for (let i = 0; i < ids.length; i += MANY) {
  const some = ids.slice(i, i + MANY);
  if (done.has(some[0])) continue;
  const query = `SELECT ?id ?item ?n ?l WHERE {
    VALUES ?id { ${some.map((s) => `"${s}"`).join(' ')} }
    ?item wdt:P1566 ?id; wikibase:sitelinks ?n; rdfs:label ?l.
    FILTER(LANG(?l) IN (${LANGS.map((l) => `"${l}"`).join()}))
  }`;
  for (let tries = 0; ; tries++) {
    const r = await fetch('https://query.wikidata.org/sparql', {
      method: 'POST',
      headers: { accept: 'application/sparql-results+json', 'user-agent': 'town-labels/1.0' },
      body: new URLSearchParams({ query }),
    }).catch(() => null);
    if (r?.ok) {
      const { results } = (await r.json()) as {
        results: { bindings: Record<'id' | 'item' | 'n' | 'l', { value: string; 'xml:lang': string }>[] };
      };
      const lines = results.bindings.map(({ id, item, n, l }) =>
        [id.value, item.value.split('/').pop(), n.value, l['xml:lang'], l.value.replace(/\s+/g, ' ')].join(
          '\t',
        ),
      );
      appendFileSync(out, [...lines, `#${some[0]}`, ''].join('\n'));
      break;
    }
    if (tries > 5) throw new Error(`${r?.status}`);
    await wait(Math.max(5000, 1000 * Number(r?.headers.get('retry-after') ?? 10)));
  }
  await wait(500);
}
console.log('done');
