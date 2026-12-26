# Our own copy of the map

Buildings, roads, water and the search of one eclipse's path, in four files on our own disk. The site asks nobody else for them. An eclipse without a copy shows its times, hills and towns, without houses, trees or search.

## Make one

On the server, from the folder the site runs in, with its image already built:

```sh
sudo HEALTH=https://a.site/on-this-server data/copy.sh 2027-08-02 2026-12-16.0 europe/spain africa/northern-africa asia/arabian-peninsula africa/horn-of-africa
```

The eclipse, the [Overture release](https://docs.overturemaps.org/release-calendar/), then the regions its path crosses, named as in [GraphHopper's list](https://download1.graphhopper.com/public/). If it stops, start it again: it goes on with the step it was in.

It works in `build/`, a disk of 10 GB of its own, in one container at a time with 1 processor, 1 GB of memory and the lowest priority. It stops by itself when the site named in `HEALTH` gets three times slower, when less than 5 GB of memory is free, and before the nightly backups.

1. `region.ts`: the shape to cut out, every square about 20 km wide that touches the path.
2. `pmtiles extract`: only the squares inside it, from the bucket. Only the closest zoom, the one the site reads.
3. `fetch.ts`: the names, one file per region. They come from OpenStreetMap, prepared for Photon.
4. `narrow.ts`: only the lines of them along the path, 200 to 350 MB, in `build/raw/<date>.jsonl.zst`. Keep that file: another language needs only step 5 again.
5. `names.ts`: one search file out of them, `search.db`, with the names in every language of the site.
6. `seal.ts`: is every square of the path there, as long as the original, and 200 of each file the same byte for byte? Only then does it write `copy.json`: release, date, sizes and SHA-256 of every file. The site ignores a folder without it.

## Use it

Put the folder where `COPY_DIR` points (`/copy` in the container, `copy/` beside `compose.yml`), named after the date of the eclipse, and restart the site. It says `own map of 2027-08-02, release …` in its log. Then add the date to `src/mapped.ts` and the `copy.json` to `data/copies`; a test checks that the two agree. To compare the copy with Overture's own tiles, start a second site without a copy and with `LIVE_MAP=1`:

```sh
node data/same.ts http://127.0.0.1:4180 http://127.0.0.1:4181
```

To go back, take the date out of `src/mapped.ts`, the folder away, and restart.

## How big

| Eclipse     | Buildings, roads, water |
| ----------- | ----------------------- |
| 6 Feb 2027  | 2.1 GB                  |
| 2 Aug 2027  | 2.5 GB                  |
| 22 Jul 2028 | 0.6 GB                  |
| 25 Nov 2030 | 0.8 GB                  |
| 20 Mar 2034 | 2.8 GB                  |
| 12 Aug 2045 | 6.1 GB                  |

Measured from the directories of release 2026-12-16.0.

## Licence

The four files are derived from OpenStreetMap and Overture and stay under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). `DATA.md` says what that asks of a public site.
