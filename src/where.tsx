import type { GeoJSONSource, LngLatBoundsLike, Map as Atlasmap, MapMouseEvent, Marker } from 'maplibre-gl';
import { render } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { again } from './again';
import { INK, style } from './atlas-style';
import { best } from './best';
import { mapmaker, patient } from './chart';
import { count } from './count';
import { coverage, localEclipse, pathMargin, type Coming } from './eclipse';
import { km, turn } from './geo';
import { code, L, root, rtl } from './lang';
import { mapped } from './mapped';
import { RAD } from './scene';
import { goodTowns } from './good';
import { Aim, Back, Close, Down, Glass, PLACES } from './icons';
import { centreLine, opening, outline, shadow, type Step } from './path';
import { fold, type Atlas, type Place } from './places';
import { loadSkies, type Skies } from './skies';
import { standsAround, standsOf, type Kind, type Stand } from './stands';
import { Strip, type Card } from './strip';
import { Tongues } from './tongues';
import { country, distance, lasting, outlook, shortDay } from './words';

export type At = { lat: number; lon: number; name?: string; snap?: boolean };
type Hit = At & {
  key: string;
  name: string;
  more: string;
  box?: [number, number, number, number];
  town?: Place;
  gets: string;
  dark: boolean;
  /** Found under a name much like the one that was typed. */
  loose?: true;
};

/** Close enough to point at one street. */
const CLOSE = 13;

/** What a place gets, next to its name. 99% is not nearly dark, so nobody reads it here. */
function hit(eclipse: Coming, p: Omit<Hit, 'gets' | 'dark'>): Hit {
  const l = localEclipse(eclipse, p.lat, p.lon);
  const light = l.cover < 0.005 ? L.none : L.light(eclipse.kind === 'ring');
  return { ...p, gets: l.dark ? lasting(l.dark, eclipse) : light, dark: l.dark > 0 };
}
const ofTown = (eclipse: Coming, town: Place) => {
  const { id, lat, lon, called: name, country: c } = town;
  return hit(eclipse, { key: `t${id}`, lat, lon, name, more: country(c), town });
};
/** Towns are known here, at once and without asking anybody. */
const towns = (atlas: Atlas, eclipse: Coming, words: string) =>
  atlas.search(words, 6).map((town) => ofTown(eclipse, town));
/** Someone who types no more than "beach" wants a good one: those we checked, the longest dark under a clear sky. */
const KIND: [RegExp, Kind][] = [
  [/^(the )?(beach(es)?|plages?|playas?|praias?|strand|spiaggia|(ال)?(شاطي|شواطي))$/, 'beach'],
  [/^(camp(ing|sites?)?|campings|acampar|(ال)?(مخيم|تخييم))$/, 'camp'],
  [/^(view(s|points?)?|mirador(es)?|mirantes?|points? de vue|مطل)$/, 'view'],
];
async function kinds(words: string, atlas: Atlas, eclipse: Coming, skies: Skies | null): Promise<Hit[]> {
  const kind = KIND.find(([test]) => test.test(fold(words)))?.[1];
  if (!kind) return [];
  const all = (await standsOf(eclipse, kind).catch(() => [])).map((s) => ({
    ...s,
    value: (s.dark / 60) * (skies?.clear(s.lat, s.lon) ?? 10),
  }));
  const near = new Set<number>();
  return all
    .sort((a, b) => b.value - a.value)
    .filter((s) => !near.has(s.town) && near.add(s.town))
    .slice(0, 8)
    .map(({ town, name, lat, lon }) => {
      const { called: by, country: c } = atlas.places[town];
      const more = [...new Set([by, country(c)])].join(L.comma);
      return hit(eclipse, { key: `s${lat},${lon}`, lat, lon, name, more });
    });
}
/** Any address, hotel or beach. */
async function find(words: string, near: { lat: number; lon: number }, eclipse: Coming, signal: AbortSignal) {
  const url = root('find');
  const [lat, lon] = [near.lat.toFixed(0), near.lon.toFixed(0)];
  url.search = String(new URLSearchParams({ q: words, lat, lon, on: eclipse.date, lang: code }));
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`${r.status}`);
  const found = (await r.json()) as (At & { id: string } & Pick<Hit, 'name' | 'more' | 'box' | 'loose'>)[];
  return found.map(({ id, ...p }) => hit(eclipse, { ...p, key: id, snap: true }));
}

/** Every city is marked by the Sun as it will look from there: bitten, a crescent, or gone but for its glow. */
const STEPS = 20;
const sun = (gone: number, ring: boolean) => {
  const size = 56;
  const c = new OffscreenCanvas(size, size).getContext('2d')!;
  const disc = (x: number, r: number, fill: string) => {
    c.fillStyle = fill;
    c.beginPath();
    c.arc(size / 2 + x, size / 2, r, 0, 7);
    c.fill();
  };
  if (gone === 1) {
    disc(0, 27, '#ffb84d66');
    disc(0, 22, ring ? '#ffb84d' : '#fff1cf');
    disc(0, ring ? 14 : 16, INK);
  } else {
    let far = 2;
    while (coverage(1, 1, far) < gone) far -= 0.01;
    disc(0, 21, INK);
    disc(0, 17, '#ffb84d');
    c.globalCompositeOperation = 'source-atop';
    disc(far * 17, 17.5, INK);
  }
  return c.getImageData(0, 0, size, size);
};

/** Once, on opening: the Moon's shadow runs down its path, as it will that day. */
function sweep(m: Atlasmap, eclipse: Coming, line: Step[]) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const view = m.getBounds();
  const seen = line.filter((p) => view.contains([p.lon, p.lat]) || view.contains([p.lon + 360, p.lat]));
  if (seen.length < 2) return;
  const [from, to] = [seen[0].when - 240e3, seen[seen.length - 1].when + 240e3];
  const t0 = performance.now() + 500;
  const last = 5200;
  const go = (t: number) => {
    const source = m.style && (m.getSource('shadow') as GeoJSONSource | undefined);
    if (!source) return;
    const k = Math.max(0, (t - t0) / last);
    const ring = k < 1 ? shadow(eclipse, from + (to - from) * k) : null;
    source.setData({
      type: 'FeatureCollection',
      features: ring
        ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }]
        : [],
    });
    if (k < 1) requestAnimationFrame(go);
  };
  requestAnimationFrame(go);
}

type Props = {
  /** Behind a spot: nothing to press or to read here meanwhile. */
  away: boolean;
  /** Not here yet, or not wanted yet. At first only a few towns. */
  atlas: Atlas | null;
  eclipse: Coming;
  /** Where the visitor was last, to come back to. */
  at: At | null;
  /** The town to look around in, if one is chosen. */
  town: Place | null;
  /** Changes when whatever was searched for is over. */
  calm: number;
  onGo(at: At): void;
  onTown(town: Place | null): void;
  onDates(): void;
  /** The map is there, or somebody is about to search. */
  onSettled(): void;
};

/** The place someone starts from, by the clock of their device. */
const homeOf = (atlas: Atlas) => atlas.fromZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
const wide = () => innerWidth >= 760;
/** Room for the panel and the strip around whatever has to be seen. */
const room = () => {
  if (!wide()) return { top: 195, bottom: 175, left: 45, right: 45 };
  const [left, right] = rtl ? [60, 490] : [490, 60];
  return { top: 60, bottom: 60, left, right };
};
const around = (all: { lat: number; lon: number }[]): LngLatBoundsLike => [
  [Math.min(...all.map((p) => p.lon)), Math.min(...all.map((p) => p.lat))],
  [Math.max(...all.map((p) => p.lon)), Math.max(...all.map((p) => p.lat))],
];

export function Where({ away, atlas, eclipse, at, town, calm, onGo, onTown, onDates, onSettled }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<Atlasmap | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const lib = useRef<typeof import('maplibre-gl') | null>(null);
  const [ready, setReady] = useState(false);
  const [skies, setSkies] = useState<Skies | null>(null);
  /** Checked spots around the town, once they are here. */
  const [stands, setStands] = useState<{ town: Place; all: Stand[] } | null>(null);
  const [on, setOn] = useState(0);
  const world = useRef<LngLatBoundsLike | null>(null);
  const [near, setNear] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [note, setNote] = useState('');
  const title = useRef<HTMLHeadingElement>(null);
  const act = useRef({ onGo, onTown, open: (_: number) => {} });
  /** The few will do for the map and the best seats: neither starts over when the others come. */
  const known = useRef(atlas);
  known.current = atlas;
  const some = !!atlas;
  const whole = atlas?.whole ? atlas : null;
  /** Puts the towns on the map. */
  const print = useRef<((atlas: Atlas) => void) | null>(null);

  useEffect(() => {
    let gone = false;
    setOn(0);
    if (!town) setStands(null);
    else
      standsAround(eclipse, town)
        .catch(() => [])
        .then((all) => !gone && setStands({ town, all }));
    return () => {
      gone = true;
    };
  }, [eclipse, town]);

  useEffect(() => {
    let gone = false;
    loadSkies(eclipse.date).then(
      (s) => !gone && setSkies(s),
      () => {},
    );
    return () => {
      gone = true;
    };
  }, [eclipse]);

  const good = useMemo(
    () => (atlas && skies ? goodTowns(eclipse, atlas, skies, homeOf(atlas)) : []),
    [eclipse, some, skies],
  );
  const spots = town && stands?.town === town ? stands.all : null;
  const cards = useMemo<Card[]>(
    () =>
      town
        ? (spots ?? []).map((s) => ({
            key: `${s.lat},${s.lon}`,
            name: s.name,
            more: L.centre(distance(s.far)),
            gets: lasting(s.dark, eclipse),
            lat: s.lat,
            lon: s.lon,
            Icon: PLACES[s.kind],
          }))
        : good.map(({ place, dark, clear }) => ({
            key: `${place.id}`,
            name: place.called,
            more: [country(place.country), outlook(clear).toLowerCase()].filter(Boolean).join(L.comma),
            gets: lasting(dark, eclipse),
            lat: place.lat,
            lon: place.lon,
          })),
    [town, spots, good, eclipse],
  );
  const open = (i: number) => {
    if (!town) return onTown(good[i].place);
    const { lat, lon, name } = spots![i];
    onGo({ lat, lon, name });
  };
  act.current = { onGo, onTown, open };

  useEffect(() => {
    if (!known.current) return;
    const few = known.current;
    let gone = false;
    let made: Atlasmap | null = null;
    (async () => {
      const lost = async () => {
        if (!gone) setNote(L.noMap);
        onSettled();
        const gl = await again(mapmaker, Infinity);
        if (!gone) setNote('');
        return gl;
      };
      const [gl, weather] = await Promise.all([
        again(mapmaker).catch(lost),
        loadSkies(eclipse.date).catch(() => null),
      ]);
      if (gone) return;
      const { Map, AttributionControl } = (lib.current = gl);
      const line = centreLine(eclipse);
      const ring = eclipse.kind === 'ring';
      const home = homeOf(few);
      const best = weather ? goodTowns(eclipse, few, weather, home).map((g) => g.place) : [];
      const first = new Set(best);
      world.current = opening(eclipse, line, home, few.places, best);
      const m =
        (made =
        map.current =
          new Map({
            container: box.current!,
            style: style(ring),
            attributionControl: false,
            locale: { 'Map.Title': L.map, 'AttributionControl.ToggleAttribution': L.sources },
            dragRotate: false,
            pitchWithRotate: false,
            maxZoom: 18,
            ...(town
              ? { center: [town.lon, town.lat], zoom: 10 }
              : at
                ? { center: [at.lon, at.lat], zoom: pathMargin(eclipse, at.lat, at.lon) > 0 ? 14.5 : 6 }
                : { bounds: world.current, fitBoundsOptions: { padding: room(), maxZoom: 6.5 } }),
          }));
      patient(m);
      m.touchZoomRotate.disableRotation();
      m.keyboard.disableRotation();
      m.addControl(new AttributionControl({ compact: true }), rtl ? 'bottom-left' : 'bottom-right');
      // Read once, then out of the way: one tap opens it again.
      setTimeout(() => {
        const by = box.current?.querySelector('.maplibregl-ctrl-attrib');
        by?.classList.remove('maplibregl-compact-show');
        by?.removeAttribute('open');
      }, 6000);
      m.on('zoom', () => setNear(m.getZoom() >= CLOSE));
      setNear(m.getZoom() >= CLOSE);
      // By keyboard the arrows move the map, and Enter is a tap in the middle of it.
      const point = ({ lat, lng }: { lat: number; lng: number }) => {
        if (m.getZoom() >= CLOSE) act.current.onGo({ lat, lon: turn(lng) });
        else m.flyTo({ center: [lng, lat], zoom: Math.min(14.5, m.getZoom() + 4) });
      };
      m.getCanvas().addEventListener('keydown', (e) => e.key === 'Enter' && point(m.getCenter()));
      m.on('click', (e: MapMouseEvent) => {
        setHits(null);
        const { x, y } = e.point;
        const label = m.getLayer('pinned')
          ? m.queryRenderedFeatures(
              [
                [x - 8, y - 8],
                [x + 8, y + 8],
              ] as never,
              { layers: ['pinned', 'towns'] },
            )[0]
          : undefined;
        if (label) return act.current.onTown(known.current!.at(label.properties.id)!);
        point(e.lngLat);
      });
      m.on('mousemove', (e: MapMouseEvent) => {
        const on =
          m.getLayer('pinned') && m.queryRenderedFeatures(e.point, { layers: ['pinned', 'towns'] }).length;
        m.getCanvas().style.cursor = on || m.getZoom() >= CLOSE ? 'pointer' : '';
      });
      m.once('style.load', () => {
        for (let i = 0; i <= STEPS; i++) m.addImage(`sun${i}`, sun(i / STEPS, ring));
        // Nothing to see, but as big as a pin.
        m.addImage('pin', { width: 84, height: 84, data: new Uint8Array(84 * 84 * 4) });
        const shape = outline(eclipse, line);
        (m.getSource('path') as GeoJSONSource).setData({
          type: 'Feature',
          properties: {},
          geometry: { type: 'Polygon', coordinates: [shape] },
        });
        const lons = shape.map((p) => p[0]);
        const lats = shape.map((p) => p[1]);
        const [w, e, s, n] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
        const close = (lat: number, lon: number, by: number) => {
          const off = (((lon - w + by) % 360) + 360) % 360;
          return lat > s - by && lat < n + by && off < e - w + 2 * by;
        };
        // Towns in the dark with their minutes. For the cities around, the bitten Sun says it: a percentage reads as a chance.
        const plain = L.light(ring).replace(/^./u, (c) => c.toLowerCase());
        print.current = ({ places }) => {
          const features = places.flatMap((p) => {
            const big = p.people > 250000;
            if (!close(p.lat, p.lon, big ? 14 : 0)) return [];
            const inside = pathMargin(eclipse, p.lat, p.lon) > 0;
            if (!inside && !big) return [];
            const l = localEclipse(eclipse, p.lat, p.lon);
            if (!inside && l.cover < 0.2) return [];
            return [
              {
                type: 'Feature' as const,
                properties: {
                  id: p.id,
                  name: p.called,
                  gets: l.dark ? `\n${lasting(l.dark, eclipse)}` : l.cover > 0.9 ? `\n${plain}` : '',
                  dark: l.dark > 0,
                  // All of it gone is for the path alone: a crescent has to stay in sight.
                  sun: `sun${l.dark ? STEPS : Math.min(STEPS - 2, Math.round(l.cover * STEPS))}`,
                  turn: l.dark ? 0 : -Math.atan2(l.sky.y, l.sky.x) / RAD,
                  // Where names would run into each other: the suggested ones, then the longest dark, then big towns.
                  order: l.dark
                    ? (first.has(p) ? -20 : 0) - l.dark / 60 - Math.log10(p.people + 1)
                    : 4 - Math.log10(p.people + 1),
                },
                geometry: { type: 'Point' as const, coordinates: [p.lon, p.lat] },
              },
            ];
          });
          (m.getSource('towns') as GeoJSONSource).setData({ type: 'FeatureCollection', features });
        };
        box.current?.setAttribute('data-ready', '');
        setReady(true);
        m.once('idle', onSettled);
        if (!at && !town) m.once('idle', () => sweep(m, eclipse, line));
      });
    })().catch(() => setNote(L.noMap));
    return () => {
      gone = true;
      made?.remove();
      map.current = null;
      setReady(false);
    };
  }, [eclipse, some]);
  useEffect(() => {
    if (ready && atlas) print.current?.(atlas);
  }, [ready, atlas]);

  const out = () => map.current?.fitBounds(world.current!, { padding: room(), maxZoom: 6.5 });
  // The map goes where the visitor goes: into a town, out to the whole path again, or to the last spot.
  const shown = useRef<Place | null>(town);
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    const was = shown.current;
    if (town) {
      if (!spots) return;
      shown.current = town;
      if (spots.length) m.fitBounds(around([town, ...spots]), { padding: room(), maxZoom: CLOSE - 0.2 });
      else m.flyTo({ center: [town.lon, town.lat], zoom: 14 });
      return;
    }
    shown.current = null;
    if (at) {
      const c = m.getCenter();
      // Where it stays light there is no spot to look for: the map is as it was left.
      if (pathMargin(eclipse, at.lat, at.lon) > 0 && km(at.lat, at.lon, c.lat, c.lng) > 0.8)
        m.jumpTo({ center: [at.lon, at.lat], zoom: 14.5 });
    } else if (was) out();
  }, [ready, town, spots, at]);

  // Every card has its pin. Out on the whole path there is room for one only: that of the card looked at.
  const pins = useRef<Marker[]>([]);
  useEffect(() => {
    if (!ready || !map.current) return;
    pins.current = cards.map(({ Icon = PLACES.town, ...c }, i) => {
      const element = document.createElement('button');
      // Out on the whole path the chosen town is a big dark Sun, close up every place has its sign.
      element.className = town ? 'pin' : `dark-sun ${eclipse.kind}`;
      element.ariaLabel = c.name;
      element.tabIndex = -1;
      if (town) render(<Icon />, element);
      element.addEventListener('click', (e) => {
        e.stopPropagation();
        if (element.classList.contains('on')) act.current.open(i);
        else setOn(i);
      });
      return new lib.current!.Marker({ element, anchor: town ? 'bottom-left' : 'center' })
        .setLngLat([c.lon, c.lat])
        .addTo(map.current!);
    });
    return () => {
      for (const p of pins.current) p.remove();
      pins.current = [];
    };
  }, [ready, cards]);
  useEffect(() => {
    const m = map.current;
    pins.current.forEach((p, i) => {
      p.getElement().classList.toggle('on', i === on);
      p.getElement().hidden = !town && i !== on;
    });
    if (!m || !ready) return;
    (m.getSource('pins') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: cards.flatMap(({ key, lat, lon, name }, i) =>
        town || i === on
          ? [
              {
                type: 'Feature' as const,
                properties: town ? {} : { name, id: +key },
                geometry: { type: 'Point' as const, coordinates: [lon, lat] },
              },
            ]
          : [],
      ),
    });
  }, [ready, cards, on]);
  /** Swiping along the row, the map follows. */
  const look = (i: number) => {
    // The row says so too when it starts over: that is no reason to stop the map on its way.
    if (i === on) return;
    setOn(i);
    const m = map.current;
    const c = cards[i];
    if (!ready || !m || !c || wide()) return;
    const { x, y } = m.project([c.lon, c.lat]);
    const { top, bottom } = room();
    if (x < 30 || x > innerWidth - 30 || y < top || y > innerHeight - bottom)
      m.panTo([c.lon, c.lat], { duration: 500 });
  };

  useEffect(() => {
    setQuery('');
    setNote('');
  }, [calm]);
  // What a phone's keyboard leaves to be seen: the list ends above it.
  useEffect(() => {
    const screen = visualViewport;
    const fit = () => box.current?.parentElement?.style.setProperty('--seen', `${screen!.height}px`);
    screen?.addEventListener('resize', fit);
    return () => screen?.removeEventListener('resize', fit);
  }, []);
  useEffect(() => {
    const words = query.trim();
    if (words.length < 2) return setHits(null);
    // Not before the towns are here: a list that starts without them would change under the finger.
    if (!whole) return (setHits(null), setNote(L.looking));
    const known = towns(whole, eclipse, words);
    setHits(best(known, words));
    setNote('');
    if (words.length < 3) return;
    const stop = new AbortController();
    const wait = setTimeout(async () => {
      count('search');
      const kind = await kinds(words, whole, eclipse, skies);
      if (stop.signal.aborted) return;
      if (kind.length) return setHits(kind);
      const c = map.current?.getCenter();
      const middle = c ? { lat: c.lat, lon: turn(c.lng) } : { lat: eclipse.top[0], lon: eclipse.top[1] };
      // Without a map of the houses a town is as close as it gets.
      const asked = mapped(eclipse) ? find(words, middle, eclipse, stop.signal) : Promise.resolve([]);
      asked.then(
        (found) => {
          const more = found.filter(
            (f) => !known.some((k) => f.box && k.name === f.name && km(k.lat, k.lon, f.lat, f.lon) < 25),
          );
          const all = [...known, ...more];
          // Better the city around it than nothing.
          const city = all.length ? null : whole.within(words);
          if (city) all.push(ofTown(eclipse, city));
          setHits(best(all, words));
          setNote(all.length ? '' : L.nothing);
        },
        () => !stop.signal.aborted && !known.length && setNote(L.silent),
      );
    }, 450);
    return () => {
      clearTimeout(wait);
      stop.abort();
    };
  }, [query, eclipse, whole]);

  const word = L.word(eclipse.kind === 'ring');
  const asks = mapped(eclipse) ? L.hotel : L.town;
  const pick = (h: Hit) => {
    // Out of the field, or a phone's keyboard stays over what was found.
    title.current?.focus({ preventScroll: true });
    if (h.loose) count('other name');
    if (h.box && map.current) {
      setHits(null);
      const [w, n, e, s] = h.box;
      map.current.fitBounds([w, s, e, n], { padding: 30, maxZoom: 14 });
    } else if (h.town) onTown(h.town);
    // The list stays behind the spot, for whoever comes back to try the next one.
    else onGo(h);
  };
  const clear = () => {
    setQuery('');
    setNote('');
    field.current?.focus();
  };
  const locate = () => {
    setNote(L.looking);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setNote('');
        onGo({ lat: coords.latitude, lon: coords.longitude });
      },
      () => setNote(L.shy),
      { timeout: 10000, maximumAge: 60000, enableHighAccuracy: true },
    );
  };

  return (
    <main class="where" inert={away}>
      <div class="map" ref={box} />
      {/* On its way, on a slow line. */}
      {!ready && note !== L.noMap && <i class={`dark-sun ${eclipse.kind} soon`} />}
      <div class="ask" onKeyDown={(e) => e.key === 'Escape' && query && clear()}>
        <header>
          {(town || near) && (
            <button
              class="back"
              aria-label={L.whole}
              onClick={() => {
                onTown(null);
                out();
              }}
            >
              <Back />
            </button>
          )}
          <h1 ref={title} tabIndex={-1}>
            {near ? L.tap : (town?.called ?? L.ask)}
          </h1>
          <button class="date" onClick={onDates}>
            <i class={eclipse.kind} />
            {shortDay(eclipse.date)}
            <Down />
          </button>
        </header>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (hits?.[0]) pick(hits[0]);
          }}
        >
          <Glass />
          <input
            ref={field}
            type="text"
            enterkeyhint="search"
            placeholder={asks}
            aria-label={asks}
            autocomplete="off"
            spellcheck={false}
            value={query}
            onFocus={onSettled}
            onInput={(e) => {
              setNote('');
              setQuery(e.currentTarget.value);
            }}
          />
          {query ? (
            <button type="button" aria-label={L.clear} onClick={clear}>
              <Close />
            </button>
          ) : (
            'geolocation' in navigator && (
              <button type="button" aria-label={L.here} title={L.here} onClick={locate}>
                <Aim />
              </button>
            )
          )}
        </form>
        {!!hits?.length && (
          <ul class="found">
            {hits.map((h) => (
              <li key={h.key}>
                <button onClick={() => pick(h)}>
                  <span>
                    <bdi>{h.name}</bdi>
                    <small>{h.more}</small>
                  </span>
                  <b class={h.dark ? 'dark' : ''}>
                    {h.gets}
                    {h.dark && <small>{word}</small>}
                  </b>
                </button>
              </li>
            ))}
          </ul>
        )}
        {/* The first one found is for the ear alone: the eye has the list. */}
        <p class={note ? 'note' : 'unseen'} role="status">
          {note || (hits?.[0] && [hits[0].name, hits[0].more, hits[0].gets].filter(Boolean).join(L.comma))}
        </p>
        {!near && !query && !!cards.length && (
          <Strip
            title={town ? L.free : L.seats}
            aside={!town ? <Tongues /> : skies && outlook(skies.clear(town.lat, town.lon))}
            word={word}
            cards={cards}
            on={on}
            onLook={look}
            onPick={open}
          />
        )}
      </div>
    </main>
  );
}
