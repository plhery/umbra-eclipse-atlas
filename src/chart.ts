// The streets and towns further out, below the ground you stand on, for whoever wants to look past it.
import type { GeoJSONSource, Map as Atlasmap, VectorTileSource } from 'maplibre-gl';
import { style } from './atlas-style';
import type { Coming } from './eclipse';
import { centreLine, outline } from './path';
import { lengthOf } from './tiles';

/** The map library, once, and only when there is a map to show. */
export const mapmaker = () =>
  Promise.all([
    import('maplibre-gl'),
    import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'),
    import('maplibre-gl/dist/maplibre-gl.css'),
  ]).then(
    ([gl, worker]) => {
      gl.setWorkerUrl(worker.default);
      return gl;
    },
    (e) => {
      // The next try fetches the code again, but not a style sheet that got lost.
      for (const l of document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]'))
        if (!l.sheet) l.replaceWith(l.cloneNode());
      throw e;
    },
  );

type Lost = { sourceId?: string; tile?: { tileID: { canonical: { x: number; y: number; z: number } } } };
/** What a hiccup of the line cost a map is asked for again: by itself it never is. */
export function patient(map: Atlasmap) {
  let lost: Lost[] = [];
  let [wait, late] = [0, 2000];
  const ask = () => {
    clearTimeout(wait);
    wait = 0;
    const all = lost;
    lost = [];
    for (const { sourceId, tile } of all) {
      const source = map.getSource(sourceId!);
      const { url, data } = (source?.serialize() ?? {}) as { url?: string; data?: unknown };
      // By name: asked for all of them, it leaves out those that failed.
      if (tile) map.refreshTiles(sourceId!, [tile.tileID.canonical]);
      else if (typeof data === 'string') (source as GeoJSONSource).setData(data);
      else if (url) (source as VectorTileSource).setUrl(url);
    }
  };
  const back = () => {
    late = 2000;
    ask();
  };
  map.on('error', (e) => {
    const { sourceId, tile } = e as Lost;
    if (!sourceId) return;
    lost.push({ sourceId, tile });
    if (wait || navigator.onLine === false) return;
    wait = window.setTimeout(ask, late);
    late = Math.min(late * 2, 30000);
  });
  addEventListener('online', back);
  map.on('remove', () => {
    clearTimeout(wait);
    removeEventListener('online', back);
  });
}

/** Its zoom, for as many pixels to a metre. */
const zoomOf = (perMetre: number, lat: number) => Math.log2((perMetre * lengthOf(lat, 0)) / 512);
/** As far out as it goes: a hundred kilometres across a phone. */
export const widest = (lat: number) => (512 * 2 ** 8) / lengthOf(lat, 0);

export class Chart {
  private map: Atlasmap | null = null;
  private asked = false;
  private over = false;
  ready = false;
  constructor(
    private readonly box: HTMLElement,
    private readonly eclipse: Coming,
    private readonly changed: () => void,
  ) {}

  /** Comes the first time someone looks further out. */
  fetch() {
    if (this.asked) return;
    this.asked = true;
    mapmaker().then(
      ({ Map }) => {
        if (this.over) return;
        const map = (this.map = new Map({
          container: this.box,
          style: style(this.eclipse.kind === 'ring', true),
          attributionControl: false,
          interactive: false,
          maxZoom: 18,
        }));
        patient(map);
        map.once('style.load', () => {
          const shape = outline(this.eclipse, centreLine(this.eclipse));
          (map.getSource('path') as GeoJSONSource).setData({
            type: 'Feature',
            properties: {},
            geometry: { type: 'Polygon', coordinates: [shape] },
          });
          this.ready = true;
          this.changed();
        });
      },
      // Another try the next time.
      () => (this.asked = false),
    );
  }
  /** Puts a place under the pin, `up` degrees from north at the top. */
  show(lat: number, lon: number, perMetre: number, up: number, pin: { x: number; y: number }) {
    const low = this.box.clientHeight - 2 * pin.y;
    this.map?.jumpTo({
      center: [lon, lat],
      zoom: zoomOf(perMetre, lat),
      bearing: up,
      padding: { top: Math.max(0, -low), bottom: Math.max(0, low), left: 0, right: 0 },
    });
  }
  destroy() {
    this.over = true;
    this.map?.remove();
  }
}
