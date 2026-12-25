// The streets and towns further out, below the ground you stand on, for whoever wants to look past it.
import type { GeoJSONSource, Map as Atlasmap } from 'maplibre-gl';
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
  ]).then(([gl, worker]) => {
    gl.setWorkerUrl(worker.default);
    return gl;
  });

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
