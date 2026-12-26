import type { StyleSpecification } from 'maplibre-gl';
import world from './data/world.json?url';
import { code, L } from './lang';
import { country } from './words';

export const INK = '#221a3a';
const FONT = ['Noto Sans Bold'];
const THIN = ['Noto Sans Regular'];
const [SEA, LAND] = ['#a9d8e2', '#f6ecd6'];
/** Further out than this we draw the world ourselves: a small file, where the map's own tiles weigh megabytes. */
const FAR = 6;
const BORDER = { 'line-color': '#a08fb4', 'line-width': 1.2, 'line-dasharray': [3, 2] };
const COUNTRY = {
  layout: {
    'text-font': THIN,
    'text-size': ['interpolate', ['linear'], ['zoom'], 2, 11, 6, 16],
    'text-max-width': 7,
  },
  paint: { 'text-color': '#7a6a93', 'text-halo-color': LAND, 'text-halo-width': 1.4 },
};
/** What the map calls a place, in the reader's language, or else in letters most people can read. */
const names = () => [
  'coalesce',
  ...[code, ...(code === 'en' || code === 'ar' ? ['en', 'latin'] : ['latin', 'en'])].map((l) => [
    'get',
    `name:${l}`,
  ]),
  ['get', 'name'],
];
const AZ = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
/** Our own small world has English names and country codes. */
const lands = () => {
  const said = AZ.flatMap((a) => AZ.map((b) => [a + b, country(a + b)])).filter(([c, name]) => c !== name);
  return code === 'en'
    ? ['get', 'name']
    : [
        'coalesce',
        ['get', ['to-string', ['get', 'code']], ['literal', Object.fromEntries(said)]],
        ['get', 'name'],
      ];
};
const kind = (name: string) => ['==', ['get', 'kind'], name];
const empty = { type: 'FeatureCollection' as const, features: [] };

/**
 * A plain map: sea, land and the dark across it. Streets and houses only come out close by.
 * Alone: without our own towns on it, so with those of the map itself.
 */
export const style = (ring: boolean, alone = false) => {
  const NAME = names();
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      map: {
        type: 'vector',
        url: 'https://tiles.openfreemap.org/planet',
        attribution:
          '© <a href="https://openmaptiles.org" target="_blank">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>, GeoNames, Copernicus <a href="about.html" target="_blank">' +
          L.privacy +
          '</a>',
      },
      world: { type: 'geojson', data: new URL(world, document.baseURI).href },
      path: { type: 'geojson', data: empty },
      shadow: { type: 'geojson', data: empty },
      towns: { type: 'geojson', data: empty },
      pins: { type: 'geojson', data: empty },
    },
    layers: [
      {
        id: 'ground',
        type: 'background',
        paint: { 'background-color': ['step', ['zoom'], SEA, FAR, LAND] },
      },
      {
        id: 'far-land',
        type: 'fill',
        source: 'world',
        maxzoom: FAR,
        filter: kind('land'),
        paint: { 'fill-color': LAND },
      },
      {
        id: 'far-lake',
        type: 'fill',
        source: 'world',
        maxzoom: FAR,
        filter: kind('lake'),
        paint: { 'fill-color': SEA },
      },
      {
        id: 'green',
        type: 'fill',
        source: 'map',
        'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass', 'farmland']]],
        minzoom: 8,
        paint: { 'fill-color': '#d5dfae', 'fill-opacity': ['match', ['get', 'class'], 'wood', 0.9, 0.35] },
      },
      {
        id: 'park',
        type: 'fill',
        source: 'map',
        'source-layer': 'landuse',
        filter: ['in', ['get', 'class'], ['literal', ['pitch', 'stadium', 'cemetery', 'playground']]],
        minzoom: 12,
        paint: { 'fill-color': '#d5dfae', 'fill-opacity': 0.7 },
      },
      {
        id: 'sand',
        type: 'fill',
        source: 'map',
        'source-layer': 'landcover',
        filter: ['==', ['get', 'class'], 'sand'],
        minzoom: 10,
        paint: { 'fill-color': '#ffe2a0' },
      },
      {
        id: 'water',
        type: 'fill',
        source: 'map',
        'source-layer': 'water',
        minzoom: FAR,
        filter: ['!=', ['get', 'brunnel'], 'tunnel'],
        paint: { 'fill-color': SEA },
      },
      {
        id: 'houses',
        type: 'fill',
        source: 'map',
        'source-layer': 'building',
        minzoom: 13.5,
        paint: { 'fill-color': '#e2cfae', 'fill-outline-color': '#cbb590' },
      },
      {
        id: 'edge',
        type: 'line',
        source: 'map',
        'source-layer': 'transportation',
        minzoom: 11,
        filter: [
          'in',
          ['get', 'class'],
          ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor']],
        ],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#d8c49c',
          'line-width': [
            'interpolate',
            ['exponential', 1.6],
            ['zoom'],
            11,
            ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 2.5, 0.6],
            16,
            ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 15, 9],
          ],
        },
      },
      {
        id: 'road',
        type: 'line',
        source: 'map',
        'source-layer': 'transportation',
        minzoom: 6,
        filter: [
          'in',
          ['get', 'class'],
          ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor']],
        ],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#fffaf0',
          'line-width': [
            'interpolate',
            ['exponential', 1.6],
            ['zoom'],
            6,
            ['match', ['get', 'class'], ['motorway', 'trunk'], 0.7, 0],
            11,
            ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 1.6, 0.2],
            16,
            ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 12, 7],
          ],
        },
      },
      {
        id: 'dark',
        type: 'fill',
        source: 'path',
        paint: {
          'fill-color': ring ? '#b4561f' : '#2a1e63',
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 6, ring ? 0.62 : 0.8, 9, 0.2, 11, 0.07],
        },
      },
      {
        id: 'rim',
        type: 'line',
        source: 'path',
        paint: { 'line-color': ring ? '#b4561f' : '#2a1e63', 'line-width': 2 },
      },
      {
        id: 'far-border',
        type: 'line',
        source: 'world',
        maxzoom: FAR,
        filter: kind('border'),
        paint: BORDER,
      },
      {
        id: 'border',
        type: 'line',
        source: 'map',
        'source-layer': 'boundary',
        minzoom: FAR,
        filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
        paint: BORDER,
      },
      {
        id: 'shadow',
        type: 'fill',
        source: 'shadow',
        paint: { 'fill-color': ring ? '#5e2406' : '#0d0a22', 'fill-opacity': ring ? 0.7 : 0.85 },
      },
      {
        id: 'far-country',
        type: 'symbol',
        source: 'world',
        maxzoom: FAR,
        filter: kind('country'),
        layout: { ...COUNTRY.layout, 'text-field': lands(), 'symbol-sort-key': ['get', 'rank'] },
        paint: COUNTRY.paint,
      },
      {
        id: 'country',
        type: 'symbol',
        source: 'map',
        'source-layer': 'place',
        minzoom: FAR,
        maxzoom: 7,
        filter: ['==', ['get', 'class'], 'country'],
        layout: { ...COUNTRY.layout, 'text-field': NAME },
        paint: COUNTRY.paint,
      },
      {
        id: 'spot',
        type: 'symbol',
        source: 'map',
        'source-layer': 'poi',
        minzoom: 14.5,
        filter: [
          'in',
          ['get', 'class'],
          ['literal', ['lodging', 'campsite', 'park', 'attraction', 'castle', 'stadium', 'harbor']],
        ],
        layout: { 'text-field': NAME, 'text-font': THIN, 'text-size': 13, 'text-max-width': 8 },
        paint: { 'text-color': '#5d4a86', 'text-halo-color': '#fffaf0', 'text-halo-width': 1.5 },
      },
      {
        id: 'quarter',
        type: 'symbol',
        source: 'map',
        'source-layer': 'place',
        minzoom: alone ? 7 : 10,
        filter: [
          'any',
          [
            'all',
            ['>=', ['zoom'], 10],
            [
              'in',
              ['get', 'class'],
              ['literal', ['village', 'suburb', 'quarter', 'neighbourhood', 'hamlet', 'island']],
            ],
          ],
          [
            'all',
            ['>=', ['zoom'], alone ? 7 : 11.5],
            ['in', ['get', 'class'], ['literal', ['city', 'town']]],
          ],
        ],
        layout: {
          'text-field': NAME,
          'text-font': THIN,
          'text-size': ['match', ['get', 'class'], ['city', 'town'], 19, 14],
          'text-max-width': 8,
          'symbol-sort-key': ['get', 'rank'],
        },
        paint: { 'text-color': INK, 'text-halo-color': '#fffaf0', 'text-halo-width': 1.6 },
      },
      {
        id: 'towns',
        type: 'symbol',
        source: 'towns',
        maxzoom: 11.5,
        layout: {
          'icon-image': ['get', 'sun'],
          'icon-size': 0.5,
          'icon-rotate': ['get', 'turn'],
          'icon-overlap': 'never',
          'icon-padding': 5,
          'text-padding': 7,
          'text-field': [
            'format',
            ['get', 'name'],
            { 'font-scale': 1 },
            ['get', 'gets'],
            { 'font-scale': 0.92, 'text-font': ['literal', THIN] },
          ],
          'text-font': FONT,
          'text-size': 15,
          'text-line-height': 1.1,
          'text-variable-anchor': ['left', 'right', 'bottom', 'top'],
          'text-radial-offset': 0.85,
          'text-justify': 'auto',
          'text-optional': false,
          'icon-optional': false,
          'symbol-sort-key': ['get', 'order'],
        },
        paint: {
          'text-color': ['step', ['zoom'], ['case', ['get', 'dark'], '#fff9ee', INK], 7.5, INK],
          'text-halo-color': [
            'step',
            ['zoom'],
            ['case', ['get', 'dark'], ring ? '#7c3510' : '#2a1e63', '#f6ecd6'],
            7.5,
            '#fffaf0',
          ],
          'text-halo-width': 1.8,
        },
      },
      // Pins stand on top of the map: names keep out from under them.
      {
        id: 'pins',
        type: 'symbol',
        source: 'pins',
        layout: {
          'icon-image': 'pin',
          'icon-size': 0.5,
          'icon-anchor': 'bottom-left',
          'icon-overlap': 'always',
        },
      },
      {
        id: 'pinned',
        type: 'symbol',
        source: 'pins',
        filter: ['has', 'name'],
        layout: {
          'icon-image': 'sun20',
          'icon-size': 0.5,
          'icon-overlap': 'always',
          'text-field': ['get', 'name'],
          'text-font': FONT,
          'text-size': 16,
          'text-variable-anchor': ['top', 'right', 'bottom-right'],
          'text-radial-offset': 1.6,
          'text-justify': 'auto',
          'text-overlap': 'always',
        },
        paint: {
          'text-color': ['step', ['zoom'], '#fff9ee', 7.5, INK],
          'text-halo-color': ['step', ['zoom'], ring ? '#7c3510' : '#2a1e63', 7.5, '#fffaf0'],
          'text-halo-width': 1.8,
        },
      },
    ],
  } as unknown as StyleSpecification;
};
