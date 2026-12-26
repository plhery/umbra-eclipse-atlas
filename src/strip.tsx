import type { ComponentChildren, FunctionComponent } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { rtl } from './lang';

/** One place to go: a town, or a spot around it. */
export type Card = {
  key: string;
  name: string;
  more: string;
  gets: string;
  lat: number;
  lon: number;
  Icon?: FunctionComponent;
};
type Props = {
  title: string;
  aside: ComponentChildren;
  /** Under the minutes: "dark", or "ring". */
  word: string;
  cards: Card[];
  /** The one lit up on the map. */
  on: number;
  onLook(i: number): void;
  onPick(i: number): void;
};

/** A row to swipe along on a phone, a list on anything wider. The card and its pin on the map go together. */
export function Strip({ title, aside, word, cards, on, onLook, onPick }: Props) {
  const row = useRef<HTMLUListElement>(null);
  /** Where the row itself last pointed, so that it does not follow its own scrolling. */
  const mine = useRef(0);
  const still = useRef(0);
  const span = () => row.current!.scrollWidth - row.current!.clientWidth;

  useEffect(() => {
    row.current!.scrollLeft = 0;
    mine.current = 0;
  }, [cards]);
  useEffect(() => {
    if (on < 0 || on === mine.current || span() < 4) return;
    mine.current = on;
    row.current!.scrollTo({
      left: (on / (cards.length - 1)) * span() * (rtl ? -1 : 1),
      behavior: 'smooth',
    });
  }, [on]);

  return (
    <section class="strip">
      <header>
        <h2>{title}</h2>
        <small>{aside}</small>
      </header>
      <ul
        ref={row}
        class="cards"
        onScroll={() => {
          clearTimeout(still.current);
          still.current = window.setTimeout(() => {
            if (!row.current || span() < 4) return;
            mine.current = Math.round((Math.abs(row.current.scrollLeft) / span()) * (cards.length - 1));
            onLook(mine.current);
          }, 90);
        }}
      >
        {cards.map(({ key, name, more, gets, Icon }, i) => (
          <li key={key}>
            <button
              class={i === on ? 'on' : ''}
              onClick={() => onPick(i)}
              onMouseEnter={() => onLook(i)}
              onFocus={() => onLook(i)}
            >
              {Icon && <Icon />}
              <span>
                <bdi>{name}</bdi>
                {more && <small>{more}</small>}
              </span>
              <b class="dark">
                {gets}
                <small>{word}</small>
              </b>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
