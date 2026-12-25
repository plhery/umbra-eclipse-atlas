// Fetches a big file, goes on where it broke off, and notes what it got: node data/fetch.ts <url> <file>
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, rmSync, statSync, writeFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const [url, file] = process.argv.slice(2);
const size = () => {
  try {
    return statSync(file).size;
  } catch {
    return 0;
  }
};
const head = await fetch(url, { method: 'HEAD' });
if (!head.ok) throw new Error(`${head.status} for ${url}`);
const [all, tag] = [Number(head.headers.get('content-length')), head.headers.get('etag') ?? ''];
for (let tries = 0; size() < all; tries++) {
  if (tries > 20) throw new Error(`${file} stops at ${size()} of ${all}`);
  const from = size();
  try {
    const r = await fetch(url, { headers: from ? { range: `bytes=${from}-`, 'if-range': tag } : {} });
    if (!r.ok || !r.body) throw new Error(`${r.status}`);
    await pipeline(
      Readable.fromWeb(r.body as never),
      createWriteStream(file, { flags: r.status === 206 ? 'a' : 'w' }),
    );
  } catch (e) {
    console.error(`${file}: ${e}, again from ${size()}`);
    await new Promise((r) => setTimeout(r, 3000));
  }
}
if (size() !== all) throw new Error(`${file} has ${size()} bytes instead of ${all}`);
const [sha256, md5] = [createHash('sha256'), createHash('md5')];
for await (const part of createReadStream(file)) (sha256.update(part), md5.update(part));
// Whoever made the file says what its sum must be.
const [sum, theirs] = [md5.digest('hex'), await fetch(`${url}.md5`)];
if (theirs.ok && !(await theirs.text()).includes(sum)) {
  rmSync(file);
  throw new Error(`${file} is not the file they made`);
}
const got = { url, bytes: all, changed: head.headers.get('last-modified'), sha256: sha256.digest('hex') };
writeFileSync(`${file}.json`, JSON.stringify(got));
console.log(JSON.stringify(got));
