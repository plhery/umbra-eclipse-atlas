/**
 * Counts visits, a few taps and how often it was busy. Never a place, a word somebody typed or an address with either in it, and nothing is
 * kept on the device. Elsewhere than on the public site, and for whoever asked not to be tracked, it does nothing.
 */
import { code, LANGS } from './lang';

const HOMES = ['umbra-eclipse.plhery.com'];
const TO = 'https://u.plhery.com/api/send';
const WEBSITE = 'bc9f8fd4-11b5-4597-ba36-86232932e930';

type Seen = 'search' | 'other name' | 'answer' | 'busy' | 'move' | 'share' | 'eclipse';
const asks = navigator as Navigator & { globalPrivacyControl?: boolean };
const on = HOMES.includes(location.hostname) && asks.doNotTrack !== '1' && !asks.globalPrivacyControl;
const from = () => {
  try {
    const { origin } = new URL(document.referrer);
    return origin === location.origin ? '' : origin;
  } catch {
    return '';
  }
};
/** One after the other: the first answer says which visit the next ones belong to. */
let last: Promise<string> = Promise.resolve('');
const send = (payload: object) => {
  if (!on) return;
  last = last.then(async (visit) => {
    const r = await fetch(TO, {
      method: 'POST',
      keepalive: true,
      credentials: 'omit',
      headers: { 'content-type': 'application/json', ...(visit && { 'x-umami-cache': visit }) },
      body: JSON.stringify({
        type: 'event',
        payload: {
          website: WEBSITE,
          hostname: location.hostname,
          screen: `${screen.width}x${screen.height}`,
          language: navigator.language,
          title: document.title,
          url: `/${LANGS.find((l) => l.code === code)!.path}`,
          referrer: from(),
          ...payload,
        },
      }),
    }).catch(() => null);
    const said = r?.ok ? await r.json().catch(() => null) : null;
    return said?.cache ?? visit;
  });
};
const done = new Set<string>();
export const visit = () => send({});
/** Once per visit is enough to know that people do it. */
export function count(name: Seen, data?: Record<string, string>) {
  const key = name + JSON.stringify(data ?? '');
  if (done.has(key)) return;
  done.add(key);
  send({ name, data });
}
