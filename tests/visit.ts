// A visitor with a keyboard and a screen reader, then one with a phone, in a real browser: node tests/visit.ts [address]
// Not part of `npm test`: it needs Chrome and a running site. Keep it off the public address, it would be counted.
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright';

const home = process.argv[2] ?? 'http://localhost:4180/';
const browser = await chromium.launch({ channel: 'chrome' });
let failed = 0;
async function visit(what: string, options: object, steps: (p: Page) => Promise<void>, path = '') {
  const context = await browser.newContext({ timezoneId: 'Europe/Paris', locale: 'en-GB', ...options });
  const p = await context.newPage();
  p.setDefaultTimeout(20000);
  try {
    await p.goto(home + path);
    if (!path.includes('/')) await p.waitForSelector('.map[data-ready]');
    await steps(p);
    console.log('  ok', what);
  } catch (e) {
    failed++;
    console.log('FAIL', what, '\n    ', (e as Error).message.split('\n').slice(0, 6).join('\n     '));
  }
  await context.close();
}
const wide = { viewport: { width: 1280, height: 800 } };
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

/** What has the focus: "h1 Málaga". */
const on = (p: Page) =>
  p.evaluate(() => {
    const { tagName, className, textContent, ariaLabel } = document.activeElement as HTMLElement;
    return `${tagName.toLowerCase()}${className ? `.${className.split(' ')[0]}` : ''} ${ariaLabel || textContent}`;
  });
const until = async (p: Page, want: RegExp) => {
  for (let i = 0; i < 100 && !want.test(await on(p)); i++) await p.waitForTimeout(100);
  assert.match(await on(p), want);
};
const type = async (p: Page, words: string) => {
  await p.locator('form input').focus();
  await p.keyboard.type(words, { delay: 40 });
  await p.waitForSelector('.found');
};
const answered = (p: Page) => p.waitForSelector('.main:not(:disabled)');

await visit('another eclipse: the keyboard stays with the date', wide, async (p) => {
  await p.locator('.date').focus();
  await p.keyboard.press('Enter');
  await p.locator('.dates li button').first().focus();
  await p.keyboard.press('Enter');
  await until(p, /^button\.date .*6 Feb 2027/);
});
await visit(
  'a search: said aloud, Escape ends it, Enter takes the first and leaves the field',
  wide,
  async (p) => {
    await type(p, 'malaga');
    assert.match(await p.locator('[role=status]').innerText(), /^Málaga, Spain, \d min/);
    await p.keyboard.press('Escape');
    await p.waitForSelector('.found', { state: 'detached' });
    assert.equal(await p.locator('form input').inputValue(), '');
    await type(p, 'malaga');
    await p.keyboard.press('Enter');
    await until(p, /^h1 Málaga/);
  },
);
await visit(
  'a spot: the map behind it is out of reach, and the way back leads to the card',
  wide,
  async (p) => {
    await type(p, 'ronda');
    await p.keyboard.press('Enter');
    const card = p.locator('.cards button').nth(1);
    await card.focus();
    const name = await card.locator('bdi').innerText();
    await p.keyboard.press('Enter');
    await until(p, new RegExp(`^main\\.spot ${name}`));
    await answered(p);
    for (let i = 0; i < 14; i++) {
      await p.keyboard.press('Tab');
      assert.equal(await p.evaluate(() => !!document.activeElement?.closest('.where')), false);
    }
    const { nodes } = await (await p.context().newCDPSession(p)).send('Accessibility.getFullAXTree');
    const heard = nodes.filter((n) => !n.ignored).map((n) => n.role?.value);
    assert.equal(heard.filter((role) => role === 'main').length, 1);
    assert.equal(heard.filter((role) => role === 'heading').length, 1);
    await p.keyboard.press('Escape');
    await until(p, new RegExp(`^button\\.on ${name}`));
  },
);
await visit('a town without checked spots: Enter on the map takes the middle', wide, async (p) => {
  await type(p, 'velez malaga');
  await p.keyboard.press('Enter');
  await until(p, /^h1 Tap your spot/);
  await p.waitForTimeout(3000);
  await p.locator('.maplibregl-canvas').first().focus();
  await p.keyboard.press('Enter');
  await until(p, /^main\.spot/);
  await answered(p);
});
await visit('a city out of the dark: back is the map as it was, with its cards', phone, async (p) => {
  await type(p, 'paris');
  await p.keyboard.press('Enter');
  await answered(p);
  assert.match(await p.locator('.sheet h1').innerText(), /won’t go dark/);
  await p.locator('.leave').tap();
  await until(p, /^h1 Will you see/);
  await p.waitForTimeout(1500);
  assert.equal(await p.locator('.cards button').first().isVisible(), true);
});
await visit('a city half a world away is found, and shown the way', phone, async (p) => {
  await type(p, 'new york');
  await p.waitForTimeout(2500);
  assert.match(
    await p.locator('.found button').first().innerText(),
    /^New York\s+United States\s+No eclipse/,
  );
  await p.locator('.found button').first().tap();
  await answered(p);
  assert.match(await p.locator('.main').innerText(), /^Take me to /);
});
await visit(
  'near the ring: the first card is a town on the map, a beach keeps the town it was chosen from',
  { ...phone, timezoneId: 'Africa/Abidjan' },
  async (p) => {
    assert.match(await p.locator('.date').innerText(), /6 Feb 2027/);
    assert.match(await p.locator('.cards button').first().innerText(), /Ghana|Côte d/);
    await type(p, 'abidjan');
    await p.keyboard.press('Enter');
    await p.waitForSelector('.cards button svg');
    await p.locator('.cards button').first().tap();
    await answered(p);
    assert.match(await p.locator('.top').innerText(), /Abidjan/);
  },
);
await visit(
  'a line that hiccups: the towns and the map come after all',
  { ...phone, serviceWorkers: 'block' },
  async (p) => {
    const lost = new Set<string>();
    await p.route(/assets\/(places|maplibre-gl-)/, (r) => {
      const url = r.request().url();
      return lost.has(url) ? r.continue() : (lost.add(url), r.abort('connectionreset'));
    });
    await p.reload();
    await p.waitForSelector('.cards button');
    await p.waitForSelector('.map[data-ready]');
    assert.ok(lost.size >= 3);
    assert.equal(
      await p.locator('.maplibregl-canvas').evaluate((e) => getComputedStyle(e).position),
      'absolute',
    );
  },
);
await visit(
  'a slow line: best seats and map without the long list of towns, a search and a spot wait for it',
  { ...phone, serviceWorkers: 'block' },
  async (p) => {
    let [asked, go] = [0, () => {}];
    const line = new Promise<void>((ok) => (go = ok));
    await p.route(/assets\/places-/, async (r) => (asked++, await line, r.continue()));
    await p.reload();
    const card = p.locator('.cards button').first();
    const seat = await card.innerText();
    await p.waitForSelector('.map[data-ready]');
    await p.locator('form input').tap();
    await p.keyboard.type('malaga');
    await p.waitForTimeout(2000);
    // What the server finds has no town in it: shown now, it would be the first of the list for a moment.
    assert.equal(await p.locator('.note').innerText(), 'Looking…');
    assert.equal(await p.locator('.found').count(), 0);
    await p.locator('form button').tap();
    await card.tap();
    await p.locator('.cards button svg').first().waitFor();
    await p.locator('.cards button').first().tap();
    assert.equal(await p.locator('.sheet h1').innerText(), 'Looking…');
    await p.locator('.leave').tap();
    assert.equal(asked, 1);
    go();
    await p.locator('.cards button').first().tap();
    await answered(p);
    await p.locator('.leave').tap();
    await p.locator('.back').tap();
    await p.waitForTimeout(1500);
    assert.equal(await card.innerText(), seat);
    await type(p, 'zahara');
    assert.match(await p.locator('.found button').first().innerText(), /^Zahara/);
  },
);
await visit(
  'a shared spot: the photo waits until the answer has what it needs',
  { ...phone, serviceWorkers: 'block' },
  async (p) => {
    let [open, early, photos] = [0, 0, 0];
    const ours = (url: string) => /\/(around|hills)\//.test(url);
    p.on('request', (r) => {
      if (ours(r.url())) open++;
      if (!r.url().includes('ign.es')) return;
      photos++;
      if (open) early++;
    });
    p.on('requestfinished', (r) => ours(r.url()) && open--);
    await p.reload();
    await answered(p);
    await p.waitForTimeout(1000);
    assert.ok(photos > 0);
    assert.equal(early, 0);
  },
  '#2027-08-02/36.7213,-4.4214',
);
await visit('a map that lost its line gets the rest of itself later', phone, async (p) => {
  const tiles: string[] = [];
  p.on('response', (r) => r.ok() && /openfreemap.*\.pbf/.test(r.url()) && tiles.push(r.url()));
  await p.context().setOffline(true);
  // Closer, where nothing has been fetched yet.
  await p.touchscreen.tap(170, 350);
  await p.waitForTimeout(3000);
  const before = tiles.length;
  await p.context().setOffline(false);
  await p.waitForTimeout(3000);
  assert.ok(tiles.length > before);
});
await visit('no line, then a line again: the answer comes by itself', phone, async (p) => {
  await type(p, 'ronda');
  await p.locator('.found button').first().tap();
  await p.waitForSelector('.cards button svg');
  await p.context().setOffline(true);
  await p.locator('.cards button').first().tap();
  await answered(p);
  assert.match(await p.locator('.sheet h1').innerText(), /offline/);
  await p.context().setOffline(false);
  await p.waitForFunction(() => /You’ll see it/.test(document.querySelector('.sheet h1')?.textContent ?? ''));
});
await browser.close();
process.exit(failed ? 1 : 0);
