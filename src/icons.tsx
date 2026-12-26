import type { ComponentChildren, FunctionComponent } from 'preact';
import type { Kind } from './stands';

const Icon = ({ children }: { children: ComponentChildren }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {children}
  </svg>
);
const icon = (d: string) => () => (
  <Icon>
    <path d={d} />
  </Icon>
);
export const Glass = () => (
  <Icon>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="M15.5 15.5 21 21" />
  </Icon>
);
export const Aim = () => (
  <Icon>
    <circle cx="12" cy="12" r="6" />
    <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
  </Icon>
);
export const Close = icon('M5 5 19 19M19 5 5 19');
export const Down = icon('M6 9.5 12 15.5 18 9.5');
export const Plus = icon('M12 5v14M5 12h14');
export const Minus = icon('M5 12h14');
export const Back = icon('M14.5 5 7.5 12l7 7');
export const Share = icon('M12 15V3.5M7.5 8 12 3.5 16.5 8M5 12.5V20h14v-7.5');
export const Home = icon('M3 11.5 12 4l9 7.5M6 10v10h12V10M10.5 20v-5h3v5');
export const Globe = () => (
  <Icon>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c-5.3 5.5-5.3 12.5 0 18M12 3c5.3 5.5 5.3 12.5 0 18" />
  </Icon>
);
export const Sun = () => (
  <Icon>
    <circle cx="12" cy="12" r="4.5" />
    <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M5 5l1.8 1.8M17.2 17.2 19 19M19 5l-1.8 1.8M6.8 17.2 5 19" />
  </Icon>
);
export const Glasses = () => (
  <Icon>
    <path d="M2.5 8h19v3.5a4 4 0 0 1-4 4h-.8a4 4 0 0 1-3.7-2.6L12 11.4l-1 1.5a4 4 0 0 1-3.7 2.6h-.8a4 4 0 0 1-4-4Z" />
  </Icon>
);

/** The kinds of places to stand. */
export const PLACES: Record<Kind, FunctionComponent> = {
  town: icon('M3 20.5V10l5-3.5 5 3.5v10.5M13 11h8v9.5M2 20.5h20M8 20.5V16M17 15v.01'),
  beach: icon('M12 3.5A8.5 8.5 0 0 1 20.5 12h-17A8.5 8.5 0 0 1 12 3.5ZM12 12v8M5 20.5h14'),
  view: () => (
    <Icon>
      <path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
      <circle cx="12" cy="12" r="2.6" />
    </Icon>
  ),
  hill: icon('M2 19.5 9 6.5l4.5 8L16 10.5l6 9Z'),
  cape: icon('M3 5v7.5h11.5L8 5ZM3 18c2 0 2 1.6 4.5 1.6S10 18 12 18s2 1.6 4.5 1.6S19 18 21 18'),
  camp: icon('M12 5.5 3 20h18ZM12 5.5 10.5 3M12 5.5 13.5 3M12 13l-4 7M12 13l4 7'),
  park: icon(
    'M12 21v-8M12 3a5 5 0 0 1 4.6 7.4A3.6 3.6 0 0 1 14.6 17H9.4a3.6 3.6 0 0 1-2-6.6A5 5 0 0 1 12 3Z',
  ),
  square: icon('M4 15.5h16l-2.5 5h-11ZM12 15.5V8M12 8c0-4-5-4-5 1M12 8c0-4 5-4 5 1'),
  sight: icon('M3 9.5 12 4l9 5.5ZM5.5 9.5V18M10 9.5V18M14 9.5V18M18.5 9.5V18M3 20.5h18'),
  tower: icon('M8.5 21 10 9h4l1.5 12ZM10 9V5.5L12 3.5l2 2V9M3.5 5.5l3 .8M20.5 5.5l-3 .8M9.3 15h5.4'),
};
