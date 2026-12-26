import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { count } from './count';
import { localEclipse, type Coming } from './eclipse';
import { km } from './geo';
import { Back, Close, Glasses, Home, Minus, Plus, Share, Sun } from './icons';
import { L, rtl } from './lang';
import { housesAt } from './mapped';
import type { Atlas, Place } from './places';
import { loadSkies } from './skies';
import { Stage, type Told } from './stage';
import { inSpain, WORLD } from './tiles';
import { Tongues } from './tongues';
import type { At } from './where';
import {
  always,
  apart,
  clock,
  country,
  distance,
  glasses,
  metres,
  named,
  near,
  shortDay,
  tight,
  wear,
} from './words';

type Props = {
  /** Not here yet: without all the towns nobody knows what time it is there. */
  atlas: Atlas | null;
  eclipse: Coming;
  at: At;
  /** The town it was chosen from, if any. */
  from: Place | null;
  onBack(): void;
  /** Off to a town where it does go dark. */
  onTown(town: Place): void;
  /** Off to another place to stand. */
  onSpot(at: At): void;
  onAnswer(): void;
  /** Tells where one has moved to, once at rest. */
  onMove(at: At): void;
};

/** Always in sight next to the picture, in the words its owner asks for. */
const photoBy = (lat: number, lon: number) =>
  inSpain(lat, lon) ? 'PNOA CC-BY 4.0 scne.es ' : WORLD ? 'Esri, Maxar ' : '';
export function Spot({ atlas, eclipse, at, from, onBack, onTown, onSpot, onAnswer, onMove }: Props) {
  const sky = useRef<HTMLCanvasElement>(null);
  const floor = useRef<HTMLCanvasElement>(null);
  const track = useRef<HTMLCanvasElement>(null);
  const sheet = useRef<HTMLElement>(null);
  const chart = useRef<HTMLDivElement>(null);
  const compass = useRef<HTMLButtonElement>(null);
  const sure = useRef<HTMLDialogElement>(null);
  const stage = useRef<Stage | null>(null);
  const [told, setTold] = useState<Told | null>(null);
  const [when, setWhen] = useState(0);
  const now = told && told.act !== 'wait' && when ? wear(told.day.local, when) : null;
  const [sent, setSent] = useState(false);

  /** A hotel is itself for a few steps, then a place to be near to, then forgotten. */
  const called = (strayed: number) =>
    !at.name ? undefined : strayed < 30 ? named(at.name) : strayed < 500 ? near(at.name) : undefined;

  /** Where one stands now, before it is in the address. */
  const here = useRef<Parameters<typeof onMove>[0]>(null);
  useEffect(() => {
    if (!atlas) return;
    let last = '';
    let rest = 0;
    const s = (stage.current = new Stage(
      {
        sky: sky.current!,
        floor: floor.current!,
        track: track.current!,
        sheet: sheet.current!,
        chart: chart.current!,
        compass: compass.current!,
      },
      eclipse,
      atlas,
      at,
      (t) => {
        const { lat, lon, day, town, ...words } = t;
        const now = JSON.stringify([
          words.big,
          words.line,
          words.act,
          words.step,
          words.bare,
          words.far,
          words.north,
          called(t.strayed),
          town.id,
          day.from,
        ]);
        clearTimeout(rest);
        here.current = { lat, lon, name: called(t.strayed) };
        // The same words a few steps on: the links in "Get ready" still have to lead there.
        rest = window.setTimeout(() => {
          onMove(here.current!);
          setTold(t);
        }, 500);
        if (now === last) return;
        last = now;
        setTold(t);
        if (words.busy) count('busy');
        if (words.act === 'wait') return;
        onAnswer();
        count('answer', { act: words.act, date: eclipse.date });
      },
      setWhen,
    ));
    loadSkies(eclipse.date).then(
      (skies) => s.setSkies(skies),
      () => s.setSkies(null),
    );
    document.fonts.ready.then(() => s.draw());
    const key = (e: KeyboardEvent) =>
      e.key === 'Escape' && !document.querySelector('dialog[open]') && onBack();
    addEventListener('keydown', key);
    return () => {
      removeEventListener('keydown', key);
      clearTimeout(rest);
      s.destroy();
    };
  }, [!atlas]);

  const zone = told?.town.zone ?? 'UTC';
  const act = () => {
    if (told?.act === 'move' || told?.act === 'stand') count('move');
    if (told?.act === 'move') stage.current?.move();
    else if (told?.act === 'stand' && told.stand) onSpot(told.stand);
    else if (told?.act === 'map') onBack();
    else if (told?.act === 'away' && told.out) onTown(told.out.place);
    else sure.current?.showModal();
  };
  const share = async () => {
    count('share');
    onMove(here.current!);
    const url = location.href;
    const place = [...new Set([name, ...town, country(told!.town.country)])].map(apart).join(L.comma);
    // Read somewhere else, by somebody who has never seen this page.
    const line = told!.line.replace(/\d\d:\d\d( Uhr)?/, (time) => L.local(time));
    const text = `${rtl ? '\u200f' : ''}${place}${L.comma}${shortDay(eclipse.date)}. ${told!.big} ${line} ${L.bring(always(told!.day.local))}`;
    if (navigator.share && matchMedia('(pointer: coarse)').matches)
      try {
        return await navigator.share({ text, url });
      } catch (e) {
        // Changed their mind.
        if ((e as Error).name === 'AbortError') return;
      }
    await navigator.clipboard.writeText(`${text}\n${url}`);
    setSent(true);
    setTimeout(() => setSent(false), 1600);
  };
  const label = !told
    ? L.looking
    : told.act === 'sure'
      ? L.ready
      : told.act === 'move'
        ? L.move(told.step ? metres(told.step) : '')
        : told.act === 'stand'
          ? L.there
          : told.act === 'map'
            ? L.back
            : told.act === 'away'
              ? L.away(told.out!.place.called, distance(told.out!.far))
              : L.looking;
  const off = told ? km(told.lat, told.lon, told.town.lat, told.town.lon) : 0;
  const name =
    (told ? called(told.strayed) : at.name && named(at.name)) ??
    (told ? (off > 0.7 ? near(told.town.called) : told.town.called) : '');
  /** A beach or a hotel says little without its town. Far out the nearest one may well be the wrong one. */
  const by = from?.called ?? (told ? (off > 8 ? country(told.town.country) : told.town.called) : '');
  const town = !told || name.includes(by) ? [] : [by];
  const local = told?.day.local;
  // Where every spot is as good as the next there is no ground to look around on, only the Sun.
  const plain = useMemo(() => !localEclipse(eclipse, at.lat, at.lon).dark || !housesAt(at.lat, at.lon), []);
  const bare = told ? told.bare : plain;
  /** Dark from then on, or as little Sun as it gets. */
  const then = local && (local.dark ? local.start : local.max);
  const street = () => {
    const { lat, lon } = told!;
    return (
      `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(6)}%2C${lon.toFixed(6)}` +
      `&heading=${local!.azimuth.toFixed(0)}&pitch=${Math.min(80, local!.altitude).toFixed(0)}&fov=90`
    );
  };

  return (
    <main class={`spot${bare ? ' light' : ''}${told ? '' : ' wait'}`} tabIndex={-1} aria-label={name}>
      <header class="top">
        <button class="leave" onClick={onBack}>
          <Back />
          {L.map}
        </button>
        <p>
          <bdi>{name}</bdi>
          <small>
            {town.map((t) => (
              <bdi>{t}</bdi>
            ))}
            {(town.length ? L.comma : '') + shortDay(eclipse.date)}
          </small>
        </p>
        <button class="share" onClick={share} disabled={!told} aria-label={L.share}>
          {sent ? L.copied : <Share />}
        </button>
      </header>
      <canvas ref={sky} role="img" aria-label={L.view} />
      {!told && <i class={`dark-sun ${eclipse.kind} soon`} />}
      <div class="time">
        {now && (
          <button class={now.off ? 'wear off' : 'wear'} onClick={() => sure.current?.showModal()}>
            <Glasses />
            {now.text}
          </button>
        )}
        {/* The slider says it already. */}
        <output aria-hidden="true">{when ? clock(when, zone) : ''}</output>
        <div class="rail">
          <canvas ref={track} />
          <input
            type="range"
            aria-label={L.time}
            aria-valuetext={when ? clock(when, zone) : ''}
            min={told?.day.from ?? 0}
            max={told?.day.to ?? 1}
            step={5000}
            value={when}
            onInput={(e) => stage.current?.setWhen(+e.currentTarget.value)}
          />
        </div>
      </div>
      <div class="chart" ref={chart} />
      <canvas ref={floor} class="floor" tabIndex={0} role="application" aria-label={L.ground} />
      <div class="tools">
        <button aria-label={L.further} onClick={() => stage.current?.nearer(false)}>
          <Minus />
        </button>
        <button aria-label={L.nearer} onClick={() => stage.current?.nearer(true)}>
          <Plus />
        </button>
        <button
          class="compass"
          ref={compass}
          aria-label={told?.north ? L.sunUp : L.northUp}
          onClick={() => stage.current?.turn()}
        >
          <i />
          {L.north}
        </button>
      </div>
      <section class="sheet" ref={sheet} aria-live="polite">
        <h1>{told ? tight(told.big) : L.looking}</h1>
        <p>{told && tight(told.line)}</p>
        <a class="by" href="about.html" target="_blank">
          {bare
            ? L.sources
            : told?.far
              ? '© OpenMapTiles, OpenStreetMap'
              : `${told ? photoBy(told.lat, told.lon) : ''}© OpenStreetMap, Overture`}
        </a>
        <button class="main" onClick={act} disabled={!told || told.act === 'wait'}>
          {tight(label)}
        </button>
      </section>
      <dialog
        ref={sure}
        aria-label={L.ready}
        onClick={(e) => e.target === sure.current && sure.current?.close()}
      >
        <button class="close" aria-label={L.close} onClick={() => sure.current?.close()}>
          <Close />
        </button>
        <h2>{L.ready}</h2>
        {told && local && (
          <ol>
            <li>
              <Home />
              <div>
                <h3>{L.home[0]}</h3>
                <p>{L.home[1]}</p>
                <a href={street()} target="_blank" rel="noopener">
                  {L.home[2]}
                </a>
              </div>
            </li>
            <li>
              <Sun />
              <div>
                <h3>{L.before[0]}</h3>
                <p>
                  {L.before[1]}
                  <b>{clock(then!, zone)}</b>
                  {L.before[2]}
                </p>
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${told.lat.toFixed(6)}%2C${told.lon.toFixed(6)}`}
                  target="_blank"
                  rel="noopener"
                >
                  {L.before[3]}
                </a>
              </div>
            </li>
            <li>
              <Glasses />
              <div>
                <h3>{L.glasses[0]}</h3>
                <p>
                  {L.glasses[1]} {glasses(local)}
                </p>
              </div>
            </li>
          </ol>
        )}
        <p class="credit">
          {L.heights}{' '}
          <a href="about.html" target="_blank">
            {L.privacy}
          </a>
        </p>
        <Tongues />
      </dialog>
    </main>
  );
}
