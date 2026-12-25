import type { Around } from './around';
import type { Day, Hills } from './judge';

/** All that the sky and the map are drawn from. */
export type Scene = {
  around: Around;
  hills: Hills | null;
  day: Day;
  /** Where you stand, in metres, and pixels for each of them. */
  x: number;
  y: number;
  zoom: number;
  /** What is up on the map, in degrees from north. */
  up: number;
  when: number;
  /** Drawn roughly while things move, finely once they rest. */
  busy: boolean;
  /** Among temples and castles, whose walls have no windows. */
  old: boolean;
  /** Whether everything towards the Sun has arrived. */
  ready: boolean;
};

export const RAD = Math.PI / 180;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export function fit(canvas: HTMLCanvasElement) {
  const r = Math.min(devicePixelRatio || 1, 2.5);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) {
    canvas.width = Math.round(w * r);
    canvas.height = Math.round(h * r);
  }
  const c = canvas.getContext('2d')!;
  c.setTransform(r, 0, 0, r, 0, 0);
  return { c, w, h, r };
}
