import '@fontsource-variable/familjen-grotesk';
import { render } from 'preact';
import { App } from './app';
import { visit } from './count';
import './style.css';

render(<App />, document.getElementById('app')!);
visit();
if (import.meta.env.PROD) navigator.serviceWorker?.register('./sw.js').catch(() => {});
