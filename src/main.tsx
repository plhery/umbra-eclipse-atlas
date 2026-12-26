import '@fontsource-variable/familjen-grotesk';
import { render } from 'preact';
import { again } from './again';
import { App } from './app';
import { visit } from './count';
import { LANGS, root, speak } from './lang';
import './style.css';

const { lang } = document.documentElement;
again(() => speak(LANGS.find((l) => l.tag === lang)?.code ?? 'en', navigator.languages))
  // Better in English than not at all.
  .catch(() => speak('en'))
  .then(() => {
    render(<App />, document.getElementById('app')!);
    visit();
  });
if (import.meta.env.PROD) navigator.serviceWorker?.register(root('sw.js')).catch(() => {});
