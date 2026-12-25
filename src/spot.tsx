import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { count } from './count';
import { localEclipse, type Coming } from './eclipse';
import { km } from './geo';
import { Back, Close, Glasses, Home, Minus, Plus, Share, Sun } from './icons';
import { housesAt } from './mapped';
import type { Atlas, Place } from './places';
import { loadSkies } from './skies';
import { Stage, type Told } from './stage';
import { inSpain, WORLD } from './tiles';
import type { At } from './where';
import { clock, country, day, distance, glasses, metres, near, tight, wear } from './words';

type Props = {
  atlas: Atlas;
  eclipse: Coming;
  at: At;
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
export function Spot({ atlas, eclipse, at, onBack, onTown, onSpot, onAnswer, onMove }: Props) {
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
    strayed < 30 ? at.name : strayed < 500 && at.name ? near(at.name) : undefined;

  useEffect(() => {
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
        rest = window.setTimeout(() => onMove({ lat, lon, name: called(t.strayed) }), 500);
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
  }, []);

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
    const url = location.href;
    const place = [...new Set([name, ...town, country(told!.town.country)])].join(', ');
    // Read somewhere else, by somebody who has never seen this page.
    const line = told!.line.replace(/from \d\d:\d\d|at \d\d:\d\d/, '$& local time');
    const text = `${place}, ${day(eclipse.label)}. ${told!.big} ${line} Bring eclipse glasses.`;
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
    ? ''
    : told.act === 'sure'
      ? 'Get ready'
      : told.act === 'move'
        ? told.step
          ? `Move me ${metres(told.step)}`
          : 'Move me'
        : told.act === 'stand'
          ? 'Take me there'
          : told.act === 'map'
            ? 'Back to the map'
            : told.act === 'away'
              ? `Take me to ${told.out!.place.name}, ${distance(told.out!.far)}`
              : 'Looking…';
  const off = told ? km(told.lat, told.lon, told.town.lat, told.town.lon) : 0;
  const name =
    (told ? called(told.strayed) : at.name) ??
    (told ? (off > 0.7 ? near(told.town.name) : told.town.name) : '');
  /** A beach or a hotel says little without its town. Far out the nearest one may well be the wrong one. */
  const town =
    !told || name.includes(told.town.name) ? [] : [off > 8 ? country(told.town.country) : told.town.name];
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
    <main class={bare ? 'spot light' : 'spot'}>
      <canvas ref={sky} role="img" aria-label="What you see from there, looking towards the Sun" />
      <div class="time">
        {now && (
          <button class={now.off ? 'wear off' : 'wear'} onClick={() => sure.current?.showModal()}>
            <Glasses />
            {now.text}
          </button>
        )}
        <output>{when ? clock(when, zone) : ''}</output>
        <div class="rail">
          <canvas ref={track} />
          <input
            type="range"
            aria-label="Time"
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
      <canvas
        ref={floor}
        class="floor"
        tabIndex={0}
        role="application"
        aria-label="Map around your spot. Drag, or use the arrow keys, to move it."
      />
      <div class="tools">
        <button aria-label="Zoom out" onClick={() => stage.current?.nearer(false)}>
          <Minus />
        </button>
        <button aria-label="Zoom in" onClick={() => stage.current?.nearer(true)}>
          <Plus />
        </button>
        <button
          class="compass"
          ref={compass}
          aria-label={told?.north ? 'Turn the map to the Sun' : 'Turn the map north'}
          onClick={() => stage.current?.turn()}
        >
          <i />N
        </button>
      </div>
      <header class="top">
        <button class="leave" onClick={onBack}>
          <Back />
          Map
        </button>
        <p>
          {name}
          <small>{[...town, day(eclipse.label)].join(', ')}</small>
        </p>
        <button class="share" onClick={share} disabled={!told} aria-label="Share this spot">
          {sent ? 'Copied' : <Share />}
        </button>
      </header>
      <section class="sheet" ref={sheet} aria-live="polite">
        <h1>{told && tight(told.big)}</h1>
        <p>{told && tight(told.line)}</p>
        <a class="by" href="about.html" target="_blank">
          {bare
            ? 'Sources'
            : told?.far
              ? '© OpenMapTiles, OpenStreetMap'
              : `${told ? photoBy(told.lat, told.lon) : ''}© OpenStreetMap, Overture`}
        </a>
        <button class="main" onClick={act} disabled={!told || told.act === 'wait'}>
          {tight(label)}
        </button>
      </section>
      <dialog ref={sure} onClick={(e) => e.target === sure.current && sure.current?.close()}>
        <button class="close" aria-label="Close" onClick={() => sure.current?.close()}>
          <Close />
        </button>
        <h2>Get ready</h2>
        {told && local && (
          <ol>
            <li>
              <Home />
              <div>
                <h3>From home</h3>
                <p>See where the Sun will be.</p>
                <a href={street()} target="_blank" rel="noopener">
                  Open Street View
                </a>
              </div>
            </li>
            <li>
              <Sun />
              <div>
                <h3>The day before</h3>
                <p>
                  Stand here at <b>{clock(then!, zone)}</b>. Sun on your face? You’ll see it.
                </p>
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${told.lat.toFixed(6)}%2C${told.lon.toFixed(6)}`}
                  target="_blank"
                  rel="noopener"
                >
                  Directions
                </a>
              </div>
            </li>
            <li>
              <Glasses />
              <div>
                <h3>Eclipse glasses</h3>
                <p>Never look at the Sun without certified ones. {glasses(local.kind)}</p>
              </div>
            </li>
          </ol>
        )}
        <p class="credit">
          Heights are measured from space and can be wrong.{' '}
          <a href="about.html" target="_blank">
            Sources and privacy
          </a>
        </p>
      </dialog>
    </main>
  );
}
