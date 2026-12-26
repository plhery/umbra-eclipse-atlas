import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { again } from './again';
import { count } from './count';
import { ECLIPSES, eclipseFor, isAhead, localEclipse, type Coming } from './eclipse';
import { km } from './geo';
import { Close } from './icons';
import { housesAt } from './mapped';
import { code, L } from './lang';
import { loadAtlas, loadFew, type Atlas, type Place } from './places';
import { Spot } from './spot';
import { Where, type At } from './where';
import { day, lands, lasting } from './words';

/** One eclipse, one town to look around in or none, one spot or none. The town goes by name and country. */
type View = { eclipse: Coming; town: string; at: At | null };

const plain = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
/**
 * #2027-08-02 is one eclipse, #2027-08-02/Tarifa,ES a town under it, #2027-08-02/36.42342,-5.14723 a spot,
 * with its name behind it when somebody sent it.
 */
const LAST = 'last-spot';
/** Without a signal, the site opens on the spot one was looking at last. */
function resume() {
  try {
    const last = localStorage.getItem(LAST);
    if (last && location.hash.length < 2 && navigator.onLine === false) history.replaceState(null, '', last);
  } catch {
    // Some browsers keep nothing.
  }
}
/** Links to Umbra, the atlas that used to live at this address: ?e=2027-08-02&lat=36.42&lon=-5.15. */
function former() {
  const q = new URLSearchParams(location.search);
  if (!q.size) return;
  const [lat, lon] = [q.get('lat'), q.get('lon') ?? q.get('lng')].map((v) => (v ? +v : NaN));
  const date = ECLIPSES.find((e) => e.date === q.get('e'))?.date ?? next().date;
  const spot = Math.abs(lat) <= 85 && Math.abs(lon) <= 180 ? `/${lat.toFixed(5)},${lon.toFixed(5)}` : '';
  history.replaceState(
    null,
    '',
    location.pathname + (location.hash || (q.has('e') || spot ? `#${date}${spot}` : '')),
  );
}
const next = () => eclipseFor(Intl.DateTimeFormat().resolvedOptions().timeZone, Date.now());
function read(): View {
  const [date, spot = '', ...named] = location.hash.slice(1).split('/').map(plain);
  const eclipse = ECLIPSES.find((e) => e.date === date) ?? next();
  const [lat, lon] = spot.split(',').map(Number);
  const real = spot && Math.abs(lat) <= 85 && Math.abs(lon) <= 180;
  // A spot remembers the town it was chosen from, to go back there.
  const from = kept()?.town ?? '';
  return {
    eclipse: eclipse as Coming,
    // A shared spot says what it is called.
    at: real ? { lat, lon, name: named.join('/').slice(0, 80) || undefined } : null,
    town: real ? from : /^.+,[A-Z]{2}$/.test(spot) ? spot : '',
  };
}
const hash = ({ eclipse, town, at }: View) =>
  [
    `#${eclipse.date}`,
    at ? `${at.lat.toFixed(5)},${at.lon.toFixed(5)}` : encodeURIComponent(town),
    encodeURIComponent(at?.name ?? ''),
  ]
    .filter(Boolean)
    .join('/');
/** What the browser keeps with every page of ours: the town a spot was chosen from, and how many spots ago the map was. */
type Kept = { town: string; deep: number };
const kept = () => history.state as Kept | null;
const slug = (p: Place) => `${p.name},${p.country}`;

export function App() {
  const [view, setView] = useState(() => (former(), resume(), read()));
  /** The few towns it opens with, then all of them. */
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const asked = useRef(false);
  /** The last spot, to come back to on the map. */
  const [last, setLast] = useState<At | null>(view.at);
  const [visit, setVisit] = useState(0);
  /** The map behind a spot can wait: the answer comes first. */
  const [told, setTold] = useState(!view.at);
  /** Counts the times someone asked for the map itself: what they searched for is over. */
  const [calm, setCalm] = useState(0);
  const dates = useRef<HTMLDialogElement>(null);
  /** Where whoever goes by keyboard or by ear goes on from: what was pressed to leave the map, or its title. */
  const back = useRef<Element | string | null>(null);
  const { eclipse, at } = view;
  const here = useRef(view);
  here.current = view;
  const town = useMemo(() => {
    const [name, country] = view.town.split(/,(?=[A-Z]{2}$)/);
    return (view.town && atlas?.find(name, country)) || null;
  }, [atlas, view.town]);

  /** All the towns: as soon as something needs them, or when there is nothing left to fetch before. */
  const all = () => {
    if (asked.current) return;
    asked.current = true;
    again(() => loadAtlas(code), Infinity).then(setAtlas);
  };
  useEffect(() => {
    if (at || (view.town && atlas && !town)) all();
  }, [at, view.town, atlas]);
  useEffect(() => {
    if (!at) again(() => loadFew(code)).then((few) => setAtlas((now) => now ?? few), all);
    const back = () => {
      const [from, to] = [here.current, read()];
      // Out of a town and back to the whole path: whatever spot came before is over.
      if (from.town && !from.at && !to.town && !to.at) setLast(null);
      setView(to);
      setVisit((v) => v + 1);
    };
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, []);

  // Under a sky that stays light, or without a map of the houses, one spot in town is as good as the next:
  // straight to the answer.
  useEffect(() => {
    if (!town || at) return;
    if (localEclipse(eclipse, town.lat, town.lon).dark && housesAt(town.lat, town.lon)) return;
    const to = { eclipse, town: '', at: { lat: town.lat, lon: town.lon, name: town.called } };
    history.replaceState({ town: '', deep: kept() ? 1 : 0 } satisfies Kept, '', hash(to));
    setView(to);
    setVisit((v) => v + 1);
  }, [town]);

  useEffect(() => {
    if (!visit) return;
    // Once the list that led here is gone.
    const wait = setTimeout(() => {
      const from = typeof back.current === 'string' ? document.querySelector(back.current) : back.current;
      const to = at ? '.spot' : '.where h1';
      const next = !at && from?.isConnected ? from : document.querySelector(to);
      (next as HTMLElement | null)?.focus({ preventScroll: true });
      if (!at) back.current = null;
    });
    return () => clearTimeout(wait);
  }, [visit]);

  const go = (to: View) => {
    if (to.at && !at) back.current = document.activeElement?.closest('.cards button') ?? null;
    const before = kept()?.deep;
    const deep = !to.at ? 0 : !at ? 1 : before ? before + 1 : 0;
    history.pushState({ town: to.town, deep } satisfies Kept, '', hash(to));
    setView(to);
    if (to.at) setLast(to.at);
    setVisit((v) => v + 1);
  };
  const goSpot = (to: At) =>
    go({ eclipse, at: to, town: town && km(town.lat, town.lon, to.lat, to.lon) < 25 ? view.town : '' });
  const goTown = (to: Place | null) => {
    setCalm((n) => n + 1);
    setLast(null);
    go({ eclipse, at: null, town: to ? slug(to) : '' });
  };
  return (
    <>
      <Where
        key={eclipse.date}
        away={!!at}
        atlas={at && !told ? null : atlas}
        eclipse={eclipse}
        at={last}
        town={town}
        calm={calm}
        onGo={goSpot}
        onTown={goTown}
        onDates={() => dates.current?.showModal()}
        onSettled={all}
      />
      {at && (
        <Spot
          key={visit}
          atlas={atlas?.whole ? atlas : null}
          eclipse={eclipse}
          at={at}
          from={town}
          onBack={() => {
            setCalm((n) => n + 1);
            // The same way back as the phone's own, or else that one would lead in here again.
            const deep = kept()?.deep;
            if (deep) return history.go(-deep);
            const to = { ...view, at: null };
            history.replaceState({ town: to.town, deep: 0 } satisfies Kept, '', hash(to));
            setView(to);
            setVisit((v) => v + 1);
          }}
          onTown={goTown}
          onSpot={goSpot}
          onAnswer={() => setTold(true)}
          onMove={(to) => {
            const spot = hash({ ...view, at: to });
            history.replaceState({ town: view.town, deep: kept()?.deep ?? 0 } satisfies Kept, '', spot);
            setLast(to);
            try {
              localStorage.setItem(LAST, spot);
            } catch {
              // Some browsers keep nothing.
            }
          }}
        />
      )}
      <dialog
        ref={dates}
        class="dates"
        aria-label={L.which}
        onClick={(e) => e.target === dates.current && dates.current?.close()}
      >
        <button class="close" aria-label={L.close} onClick={() => dates.current?.close()}>
          <Close />
        </button>
        <h2>{L.which}</h2>
        <ul>
          {ECLIPSES.filter((e) => isAhead(e, Date.now())).map((e) => (
            <li key={e.date}>
              <button
                aria-current={e === eclipse}
                onClick={() => {
                  dates.current?.close();
                  setLast(null);
                  count('eclipse', { date: e.date });
                  go({ eclipse: e, town: '', at: null });
                  back.current = '.date';
                }}
              >
                <i class={e.kind} />
                <span>
                  {day(e.date)}
                  <small>{lands(e.where)}</small>
                </span>
                <b>
                  {/* A number keeps its unit when the words break. */}
                  {lasting(e.longest, e).replace(/(\d) /g, '$1\u00a0')}
                  <small>{L.word(e.kind === 'ring')}</small>
                </b>
              </button>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  );
}
