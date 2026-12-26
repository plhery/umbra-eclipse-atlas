import { Globe } from './icons';
import { CHOICE, code, L, LANGS, root } from './lang';

/** Another language is another address: the same place opens there. */
const change = (to: string) => {
  const url = root(LANGS.find((l) => l.code === to)!.path);
  try {
    localStorage.setItem(CHOICE, to);
  } catch {
    // Some browsers keep nothing: the front door has to be told.
    if (to === 'en') url.search = '?lang=en';
  }
  url.hash = location.hash;
  location.assign(url);
};

/** The languages, each in its own words. */
export const Tongues = () => (
  <label class="tongues">
    <Globe />
    <select aria-label={L.language} value={code} onChange={(e) => change(e.currentTarget.value)}>
      {LANGS.map((l) => (
        <option key={l.code} value={l.code} lang={l.tag}>
          {l.name}
        </option>
      ))}
    </select>
  </label>
);
