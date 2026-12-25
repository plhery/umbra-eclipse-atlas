// The picture people see under a shared link, and the icon on a phone: node data/share.mjs, with the site running.
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import sharp from 'sharp';

const SITE = process.env.SITE ?? 'http://localhost:4180';
const SPOT = process.env.SPOT ?? '#2027-08-02/35.78367,-5.81146';
const out = (name) => new URL(`../public/${name}`, import.meta.url).pathname;

const browser = await chromium.launch({ channel: 'chrome' });
// Wider than the picture, so that the Sun stands right of the words.
const page = await browser.newPage({ viewport: { width: 1740, height: 1300 }, reducedMotion: 'reduce' });
await page.goto(`${SITE}/${SPOT}`);
await page.waitForSelector('.main:not(:disabled)');
await page.addStyleTag({
  content: `
    .spot { grid-template-rows: 630px auto 1fr !important }
    .spot > :not(canvas:first-child), .where { visibility: hidden }
    #says { position: fixed; left: 72px; top: 150px; width: 560px; color: #fff9ee;
      font-size: 104px; font-weight: 700; line-height: 0.96; letter-spacing: -0.04em }
  `,
});
await page.evaluate(() => {
  const says = document.createElement('div');
  says.id = 'says';
  says.textContent = 'Will you see the eclipse?';
  document.body.append(says);
  dispatchEvent(new Event('resize'));
});
await page.waitForTimeout(1500);
const shot = await page.screenshot({ clip: { x: 0, y: 0, width: 1200, height: 630 } });
await sharp(shot).jpeg({ quality: 88 }).toFile(out('share.jpg'));
await browser.close();
// A phone rounds the corners itself.
const icon = (await readFile(out('icon.svg'), 'utf8')).replace('rx="15" ', '');
await sharp(Buffer.from(icon), { density: 300 }).resize(180).png().toFile(out('icon-180.png'));
await sharp(Buffer.from(icon), { density: 600 }).resize(512).png().toFile(out('icon-512.png'));
