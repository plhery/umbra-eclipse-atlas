# Cover the Sun

![A black Sun with a bright rim over trees and a house at dusk](public/share.jpg)

**[umbra-eclipse.plhery.com](https://umbra-eclipse.plhery.com)**

Type a hotel, a beach or an address, and see whether you will see the eclipse from exactly there: what stands in front of the Sun, how tall it is, and how far to walk to get clear of it. It has the 31 total and ring eclipses from 2027 to 2049. Houses, streets and search are there for the paths we have a map of, 6 February and 2 August 2027 so far. For the others it knows the times, the hills and the towns, and says so.

1. Search, use where you are, or tap the map. The dark band is where it goes dark; each town shows for how long.
2. The top half is the view from that spot, the bottom half is the ground seen from above, with the shadows at that minute. Drag the ground to stand somewhere else, drag the time to see the Sun move.
3. The answer is one line: "You'll see it", what is in the way, or "Can't tell from here". "Move me" goes to the nearest clear place.

## Run

```sh
npm install
npm run dev     # the server on 4180, Vite in front of it
npm test
node tests/visit.ts # a visitor by keyboard, one by phone, in Chrome, on the site on 4180
npm run build
npm start       # serves dist/ and the squares on 4180
```

`PORT`, `CACHE_DIR`, `CACHE_GB` (20), `AT_ONCE` (10), `HANDS` (2), `COPY_DIR`, `SITE_DIR`, `SITE_URL` and `NOINDEX` change the server. The map of a path is made once with `data/copy.sh` (`data/COPY.md`). `data/warm.ts` then asks the site for what people will want first. Without a map, `LIVE_MAP=1` reads Overture's own tiles: for your own machine only, they don't allow it on a public site.

The name and the address of the code are in one place, the top of `vite.config.ts`.

Outside Spain there is no photo we may show, so the ground is drawn from the same heights. `VITE_WORLD_PHOTO=on`, set for both the build and the server, shows Esri's photo on your own machine.

## Where things are

- `server/`: makes one square of the world at a time (up to 300 m wide, 512 x 512 cells) with the height of every tree and building and how sure that height is, and keeps it on disk. `sources.ts` reads the open data, `tile.ts` puts it together, on the threads of `hands.ts`, `limits.ts` holds the queue and the share of each visitor. `copy.ts` and `names.ts` read our own copy of the map and answer a search from its names.
- `src/judge.ts`: the answer, without any screen code (nor in `eclipse.ts` and `path.ts`). Every height has a doubt. "You'll see it" needs the tallest guess to stay under the Sun from the first dark second to the last.
- `src/around.ts`, `src/ground.ts`: the squares around a spot, and the hills up to the horizon.
- `src/stage.ts`: ties a spot, its squares and its answer together.
- `src/eclipse.ts`: Besselian elements and every time, duration and height of the Sun. `tests/reference.json` holds the values it is checked against. `src/path.ts`: the dark band and the Moon's shadow on the map.
- `src/view.ts`, `src/floor.ts`, `src/scene.ts`: draw the view and the ground.
- `src/where.tsx`, `src/spot.tsx`: the two screens. `about.html`: sources and privacy.
- `src/mapped.ts`: the eclipses we have a map of.
- `src/lang/`, `src/about/`: every word on the site, one file per language, each at its own address (`/es/`, `/pt-br/`, `/fr/`, `/de/`, `/it/`, `/ar/`). A new language is a line in `src/lang/list.ts`, a file in each folder, its names (`data/said.ts`) and its share picture (`data/share.mjs`). Have somebody who grew up with it read it, the sentences about glasses twice.
- `src/count.ts`: counts visits, six taps and busy moments on the public address, never a place.

## Data

`DATA.md` lists every source with its licence, what it allows on a public site and the credit it asks for.

The towns, paths and weather in `src/data` are made by the scripts in `data/`:

```sh
node data/elements.ts                      # Besselian elements of every eclipse
node data/hours.ts                         # which hours of weather each path needs
uv run data/clouds.py 2027-08-02 9,10,11   # clear days, 2006 to 2025, one eclipse at a time
node data/bake.ts                          # towns, paths, suggestions
node data/few.ts                           # the 1,500 of those towns the opening starts with
```

Put `cities15000.txt` and `cities500.txt` from GeoNames in `data/raw` first; each script says at the top what else it needs. A day counts as clear when cloud cover at the hour of the eclipse was 30% or less.

## Before this

Until December 2026 this address and this repository were Umbra, an eclipse atlas. Its last version is the branch `umbra-v1`.

## Licence

The code is under the MIT licence (`LICENSE`). The map data keeps its own licences: `DATA.md`.
