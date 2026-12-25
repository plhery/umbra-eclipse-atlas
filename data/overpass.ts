/** Asks OpenStreetMap, patiently: the free servers are often full. The first one welcomes everybody, the second one only a question now and then. */
const SERVERS = [
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];
export async function overpass<T>(query: string, enough = (_: T[]) => true): Promise<T[]> {
  for (let n = 0; ; n++) {
    const r = await fetch(SERVERS[n % SERVERS.length], {
      method: 'POST',
      body: new URLSearchParams({ data: `[out:json][timeout:90];${query}` }),
      headers: { 'user-agent': 'eclipse-map-build/1.0' },
      signal: AbortSignal.timeout(120e3),
    }).catch(() => null);
    const got = r?.ok
      ? await r.json().then(
          (j) => (j as { elements: T[] }).elements,
          () => null,
        )
      : null;
    if (got && enough(got)) return got;
    if (n > 40) throw new Error(`OpenStreetMap: ${r?.status}`);
    await new Promise((next) => setTimeout(next, Math.min(60, 4 * (n + 1)) * 1000));
  }
}
