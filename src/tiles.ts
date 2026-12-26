// What the server and the page agree on: the squares, and what their colours mean.
export const ZOOM = 17;
/** Cells along one side of a square. */
export const SIDE = 512;
const RAD = Math.PI / 180;

/**
 * One byte for a height. Trees: fifths of a metre. Buildings: the same up to 36 m, then 6 m at a time,
 * because a tower matters as much as a shed.
 */
export const packTree = (metres: number) => Math.min(255, Math.round(metres * 5));
export const packWall = (metres: number) =>
  metres <= 36 ? Math.round(metres * 5) : Math.min(255, 180 + Math.max(1, Math.round((metres - 36) / 6)));
export const treeHeight = (code: number) => code / 5;
export const wallHeight = (code: number) => (code <= 180 ? code / 5 : 36 + (code - 180) * 6);

/** Points along one side of a piece of hill: half a terrain tile, so that less comes along that nobody looks at. */
export const PIECE = 128;
/**
 * Hills come in steps, or most of what is sent would be noise: four metres for the ones more than 17 km away, half a
 * metre for those nearer, a quarter for the ground close by. Other steps need another address: browsers keep the pieces.
 */
export const stepOf = (zoom: number) => (zoom < 9 ? 4 : zoom < 12 ? 0.5 : 0.25);
/** In two bytes. The bottom of the sea is of no use to anyone. */
export const packHill = (metres: number, zoom: number) => Math.round(Math.max(0, metres) / stepOf(zoom));
export const hillHeight = (high: number, low: number, zoom: number) => (high * 256 + low) * stepOf(zoom);

/**
 * What the ground is where nothing stands on it. Blind: town whose buildings no map knows. Unsure: a gap in such a
 * town, too narrow to say so of. Leafy: dark green on the photo, but no tree on the tree map. Verge: beside a big road,
 * where cars may still be, or a cemetery, a school yard, an airfield: nobody is sent there.
 */
export const USE = { open: 0, road: 1, water: 2, blind: 3, unsure: 4, leafy: 5, verge: 6 };

/** Whole and part squares, from the top left corner of the world. */
export const squareAt = (lat: number, lon: number, zoom = ZOOM) => ({
  x: ((lon + 180) / 360) * 2 ** zoom,
  y: ((1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2) * 2 ** zoom,
});
export const placeOf = (x: number, y: number, zoom = ZOOM) => ({
  lat: Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** zoom))) / RAD,
  lon: (x / 2 ** zoom) * 360 - 180,
});
/** Metres along one square. */
export const lengthOf = (lat: number, zoom = ZOOM) => (40075016.686 * Math.cos(lat * RAD)) / 2 ** zoom;

/** Spain photographs itself from planes, much sharper than anything from space. */
export const inSpain = (lat: number, lon: number) =>
  (lat > 35.95 &&
    lat < 43.85 &&
    lon > -9.4 &&
    lon < 4.4 &&
    // Portugal, then France.
    !(lat < 42.2 && lat > 36.9 && lon < -7.4) &&
    !(lat > 43.4 && lon > -1.75) &&
    !(lat > 42.9 && lon > -0.4) &&
    !(lat > 42.5 && lon > 1.9)) ||
  (lat > 27.6 && lat < 29.5 && lon > -18.3 && lon < -13.3) ||
  // Ceuta and Melilla.
  (lat > 35.868 && lat < 35.95 && lon > -5.36 && lon < -5.27) ||
  (lat > 35.262 && lat < 35.33 && lon > -2.972 && lon < -2.9);

/** Photos of everywhere else belong to Esri: showing them in public takes an account. Only on when asked for, on one's own machine. */
export const WORLD =
  (typeof process === 'undefined' ? import.meta.env.VITE_WORLD_PHOTO : process.env.VITE_WORLD_PHOTO) === 'on';
/**
 * How high a building nobody measured may stand, in metres: a block of flats. On the Arabian Peninsula nothing is
 * measured and hotels are towers.
 */
export const highest = (lat: number, lon: number) =>
  lat > 12 && lat < 30 && lon < 60 && lon > 34.6 + (28.5 - lat) / 2 ? 60 : 25;
/** Where a photo shows whether trees and houses are where the map puts them. */
export const photographed = (lat: number, lon: number) => WORLD || inSpain(lat, lon);

export const photoTile = (z: number, x: number, y: number, spain: boolean) =>
  spain
    ? `https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&format=image/jpeg&tilematrixset=GoogleMapsCompatible&tilematrix=${z}&tilerow=${y}&tilecol=${x}`
    : `https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
