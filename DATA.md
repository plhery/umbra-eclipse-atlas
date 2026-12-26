# Where everything comes from

Terms read on 24 and 25 December 2026. Quotes are word for word; "not stated" means the page says nothing about it.

## In short

| Source                                          | Used for                        | Asked by              | On a public site                                                         |
| ----------------------------------------------- | ------------------------------- | --------------------- | ------------------------------------------------------------------------ |
| [Our own copy](#our-own-copy)                   | buildings, roads, water, search | our server            | Yes, with credit and an offer of how it is made. The two of 2027, so far |
| [Overture Maps tiles](#overture-maps)           | making the copy                 | us, once per path     | Not asked by the site: "Don't use these tiles in production."            |
| [Meta and WRI trees](#trees)                    | tree heights                    | our server            | Yes, with credit                                                         |
| [Google Open Buildings](#google-open-buildings) | building heights                | our server            | Yes, with credit                                                         |
| [Terrain Tiles](#hills)                         | hills                           | our server, kept      | Yes, with credit                                                         |
| [PNOA, Spain](#aerial-photo-of-spain)           | photo                           | the visitor's browser | Yes, with credit next to the photo                                       |
| [OpenFreeMap](#map)                             | the map close by, its letters   | the visitor's browser | Yes, business too; no promise that it stays                              |
| [Natural Earth](#map)                           | the map from far away           | nobody, it is a file  | Yes, public domain                                                       |
| [Google Street View](#street-view)              | a link that opens in a new tab  | nobody, until clicked | Yes, no key                                                              |
| [Esri World Imagery](#esri-world-imagery)       | nothing                         | nobody                | **No, switched off**                                                     |

Nothing here needs an account, a key or money today. Used once, to prepare the site: [ERA5](#weather), [EOT20](#tides), [GeoNames and Wikidata](#towns), [Overpass](#openstreetmap-by-way-of-overpass), [NASA and IMCCE](#eclipse-times).

What a visitor's browser contacts: our server, OpenFreeMap, and IGN for the photo when looking at Spain. The two see an IP address and which part of the map is on screen. On the public address it also tells our own Umami that somebody came, which of six things they did and whether it was busy (`src/count.ts`): never a place, a search or a coordinate. No cookies, and nothing at all for browsers that ask not to be tracked. `about.html` says all this to visitors.

## Eclipses without a copy

The site has a map of its own for the eclipses in `src/mapped.ts`. For the others it asks nobody: it shows the times, the hills and the towns, says that it has no map of houses and trees there yet, and offers no search beyond the towns. A copy (`data/COPY.md`) and one line in `src/mapped.ts` add an eclipse.

## Our own copy

Buildings, roads and water of one path, cut out of an Overture release, and a search file made of OpenStreetMap names. `data/COPY.md` says how, `copy.json` beside the files says from what and when. Overture's releases go away after 60 days, ours stays.

- The names are the "JSON data dumps" for Photon that [GraphHopper](https://download1.graphhopper.com/public/) makes every week: "You can use these dumps to set up your own local Photon server." OpenStreetMap data, ODbL. Asked for once per copy.
- Licence of the copy: a "Derivative Database" under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/), so ODbL too. 4.4: "Any Derivative Database that You Publicly Use must be only under the terms of: i. This License".
- What it asks of a public site (4.6): to offer "a copy in a machine readable form of: a. The entire Derivative Database; or b. A file containing all of the alterations made to the Database or the method of making the alterations to the Database (such as an algorithm)", "free of charge if distributed over the internet". We choose b: `data/copy.sh`, the scripts it calls, and the `copy.json` of every copy in `data/copies` are in the public repository, and `about.html` links to them.
- What the reader must be told (4.3): that the content "was obtained from the Database, Derivative Database […] and that it is available under this License". The credit on the screens links to `about.html`, which says so and links to both.
- Trees, heights and photos are not in it. They have their own licences and meet it only in the finished squares.

## Read live

### Overture Maps

Buildings, roads and water, as tiles from the bucket `overturemaps-extras-us-west-2`. Read once to make a copy, and live only with `LIVE_MAP=1` on one's own machine.

- Licence: ODbL for the three themes used ([attribution](https://docs.overturemaps.org/attribution/)). Business use is fine under ODbL; a database made from it must be shared under the same licence if we hand it out.
- Hosted tiles: "Don't use these tiles in production." "Applications that need a stable basemap should build their own tiles from Overture data." ([cloud sources](https://docs.overturemaps.org/getting-data/cloud-sources/))
- How long: "a maximum of 60 days (two monthly releases)" ([release calendar](https://docs.overturemaps.org/release-calendar/)).
- Limits, caching: not stated. We keep the finished squares.
- Credit: "© OpenStreetMap contributors, Overture Maps Foundation", and the other sources through their attribution page.

### Trees

Meta and World Resources Institute, canopy height maps version 2, bucket `dataforgood-fb-data`.

- Licence: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) ([registry entry of version 2](https://registry.opendata.aws/dataforgood-fb-forestsv2/)). Business use and keeping copies are fine under it.
- Limits: not stated. "No AWS account required."
- Credit: "Meta and World Resources Institude (WRI) - 2026. Version 2 High Resolution Canopy Height Maps (CHMv2). Source imagery for CHM © 2016 Vantor."

### Google Open Buildings

Building heights, 2.5D Temporal, bucket `open-buildings-temporal-data`. Africa, Asia and the Americas, not Europe.

- Licence: CC BY 4.0 or ODbL, whichever we prefer ([project page](https://sites.research.google/gr/open-buildings/temporal/)). We take CC BY 4.0.
- Limits: not stated. Credit: no fixed wording.

### Hills

Terrain Tiles, put together by Mapzen from public surveys, bucket `elevation-tiles-prod`.

- Licence: that of each survey, all open ([list](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)). The credit links to that list.
- "The S3 tiles are meant for efficient networking with EC2 resources only"; others "could put your own Cloudfront or other CDN in front of them" ([how to use](https://github.com/tilezen/joerd/blob/master/docs/use-service.md)). So our server asks once and keeps them, and no visitor's browser goes there. What it hands out is rounded, to 4 m for hills more than 17 km away, half a metre nearer by and a quarter on the spot (`src/tiles.ts`): a fifth of the weight, and the same answers.

### Aerial photo of Spain

PNOA, by the Instituto Geográfico Nacional.

- Licence: CC BY 4.0 ([licence, in Spanish](https://www.ign.es/resources/licencia/Condiciones_licenciaUso_IGN.pdf)). The service itself says "No se aplican condiciones" (no conditions apply) and "CC BY 4.0 scne.es".
- Live use: "se permite el acceso a este servicio en cualquier caso" (access is allowed in any case), if IGN is named ([legal notice](https://www.ign.es/web/ign/portal/info-aviso-legal)).
- Credit: must be readable next to the photo. We show "PNOA CC-BY 4.0 scne.es" on it.
- Limits, caching: not stated.

### Map

OpenFreeMap, `tiles.openfreemap.org`: map tiles and letters.

- "Is commercial usage allowed?" "Yes." "There are no limits on the number of map views or requests" ([openfreemap.org](https://openfreemap.org/)).
- "We aim to maintain the Site's availability but may discontinue it at any time without notice." ([terms](https://openfreemap.org/tos/))
- Not allowed: collecting their tiles by machine. We don't.
- Credit: "© OpenMapTiles © OpenStreetMap", shown on the map.

Natural Earth 5.1.2, 1:50m: coasts, big lakes, borders and country names for the first screen, where OpenFreeMap's tiles would weigh 3.7 MB, almost all of it city names in eighty languages. `node data/world.ts` makes `src/data/world.json` (160 KB on the way). "All versions of Natural Earth raster + vector map data found on this website are in the public domain" ([terms](https://www.naturalearthdata.com/about/terms-of-use/)). Disputed borders look like any other border.

### Street View

A plain link. "You don't need a Google API key, a Google Cloud console project, or a Cloud Billing account" ([Maps URLs](https://developers.google.com/maps/documentation/urls/get-started)). Nothing of Google's loads in our page.

### Esri World Imagery

Off. We found no page that allows its photos on a public site without an account, so the ground is drawn instead. `VITE_WORLD_PHOTO=on` brings it back on one's own machine, to check our answers.

## Used once, results in this repository

### Weather

ERA5, Copernicus Climate Change Service, 2006 to 2025, read from [Google's copy](https://github.com/google-research/arco-era5). CC BY ([dataset](https://cds.climate.copernicus.eu/datasets/reanalysis-era5-single-levels)). Business use needs the credit: "contains modified Copernicus Climate Change Service information". Neither the European Commission nor ECMWF is responsible for what we make of it.

### Tides

[EOT20](https://doi.org/10.17882/79489), DGFI-TUM (Hart-Davis and others, 2021), CC BY 4.0: the level of the sea at the hour of an eclipse, once per copy (`data/tides.py`, `data/tides.ts`). Our sums give the same level as [Neaps](https://github.com/neaps) from the same constituents, within 12 cm at ten gauges of both paths. Only the coast around Las Grutas has high water, 2.3 m above the middle, at that hour: a metre is what we call high. The beaches there are OpenStreetMap's.

### Towns

[GeoNames](https://www.geonames.org/export), CC BY 4.0, "commercial usage is allowed", credit with a link.

What they are called in the other languages of the site comes from [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing) (CC0, no credit asked) and GeoNames' alternate names (`data/labels.ts`, `data/said.ts`). Where a reader of the language knew better, the name is ours: `data/rather.json`. The search gives a place the name OpenStreetMap has in the reader's language, else the one written there. It knows hotels, beaches and camp sites by any word for them: "plage tarifa" finds Playa Chica.

### OpenStreetMap by way of Overpass

Hotel counts, sights and the names of places to stand. The data is ODbL. The public servers are for preparing the site only, never for visitors: `overpass.private.coffee` allows any project "including commercial use"; `overpass-api.de` only one-off questions, so it comes second.

The places to stand of 2 August 2027 and 6 February 2027 were each looked at on a photo from above before they went in. The ones that failed are kept by name in `data/looked.ts`.

### Eclipse times

Computed here. The tests compare them with [OPALE](https://opale.imcce.fr), the space service of the Paris Observatory (Licence Ouverte 2.0), and with the path tables of [Fred Espenak, NASA's GSFC](https://eclipse.gsfc.nasa.gov), which allow copies with credit.

### Letters

Familjen Grotesk, and Readex Pro for Arabic. SIL Open Font License, served by us.
