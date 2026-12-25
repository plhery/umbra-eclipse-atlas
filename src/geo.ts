const RAD = Math.PI / 180;
/** Web Mercator, in degrees so that it matches longitude at the equator. */
export const mercator = (lat: number) => Math.asinh(Math.tan(lat * RAD)) / RAD;
export const unmercator = (y: number) => Math.atan(Math.sinh(y * RAD)) / RAD;
/** Longitude difference the short way round. */
export const turn = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;
export const km = (aLat: number, aLon: number, bLat: number, bLon: number) => {
  const s =
    Math.sin(((bLat - aLat) * RAD) / 2) ** 2 +
    Math.cos(aLat * RAD) * Math.cos(bLat * RAD) * Math.sin(((bLon - aLon) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s)));
};
/** Direction from one place to another, in degrees from north. */
export const bearing = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const d = (b.lon - a.lon) * RAD;
  const y = Math.sin(d) * Math.cos(b.lat * RAD);
  const x =
    Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) -
    Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos(d);
  return (Math.atan2(y, x) / RAD + 360) % 360;
};
