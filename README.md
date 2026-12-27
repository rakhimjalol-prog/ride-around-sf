# Ride Around SF

[![Ride Around SF](public/card.jpg)](https://ridearoundsf.com)

**Ride an e-scooter around the real San Francisco, in your browser: [ridearoundsf.com](https://ridearoundsf.com)**

This version covers northern San Francisco, including the Golden Gate Bridge, the waterfront and downtown. The playable area uses 565 of 2,254 city tiles (37.0 km² including water). The full source data stays in `public/` for distant scenery and future changes. Adjust the tile boundaries in [src/core/area.ts](src/core/area.ts).

Inspired by [bikearoundnyc.com](https://bikearoundnyc.com) by [@anmoltukrel](https://x.com/anmoltukrel); no code or models were taken from it. Made in 23.7 hours with Claude Opus 5.6 and 69 agents, most of which had one small job.

## Drive a car

The car can exceed the displayed speed limit. **EST. MPH** marks an estimated limit. A [driving violation](docs/driving-rules.md#applying-the-list-to-this-game) turns the map at the top left into flashing police lights, and driving goes on. Click or tap the lights, or press **O**, to pause and see the training ticket: every kind of violation since the lights came on, each once. The lights stay for 30 seconds of driving; after that no violation is ticketed for 60 seconds. Select **Resume driving** or press **Enter** to continue. Speeding tickets start at 5 mph over the limit. Slow to the limit to end a speeding episode.

Press **V** while stopped on the scooter to switch to a hatchback. If there is too little room, the game looks for a nearby lane. You can also start in the car by adding `?vehicle=car` to the game URL.

Press **C** to switch between the driver's seat and the chase camera. Look around with the mouse. To start inside the car, use `?vehicle=car&view=driver`.

In the driver's seat, use the rearview mirror above the windshield and look to either side for the door mirrors. Reversing turns on the backup camera. Its colored lines estimate the rear corners’ path on level ground as you steer.

Use **W** to accelerate, **A/D** to steer, and **S** to brake. Keep holding **S** to reverse. **B** sounds the horn and **R** returns you to the road. To walk, stop, press **V** to switch back to the scooter, then **E** to get off.

### Car lessons

Use the on-screen controls or these keys.

| Key | Action |
| --- | --- |
| **Z / X** | Signal left or right. Press again to cancel. |
| **H** | Cycle headlights through Auto, On and Off. |
| **J** | Engage Park while stopped or release it to drive. Use **A / D** to turn the wheels. |
| **I** | While stopped near a crash, simulate helping and exchanging information. |
| **K** | Open Practice. Pick a drill or choose Free drive to clear it. |

Practice offers a school bus, an approaching emergency vehicle, dense fog, a school zone and a no-turn-on-red sign. Choose **School bus** on a straight street with a clear curb. Slow on amber and stop before the bus on red. Wait until the red lights go out, then pass only when safe.

Choose **Emergency** on a through street to summon an ambulance. Watch the mirrors and listen for the siren. Clear any intersection, pull over to the right and stay stopped until the ambulance passes. Select **Free drive** to end a drill. Ambulances can also appear in free drive after about 1.2 km of driving. The [lesson notes](docs/driving-rules.md#phase-2) explain the detection limits and penalty estimates.

## Languages

Add `?lang=es`, `?lang=ru`, `?lang=ja` or `?lang=zh` (Simplified Chinese) to the address to play in Spanish, Russian, Japanese or Chinese. Everything the game says changes, the stories too; street names stay as on the signs. To translate something new, wrap the English in `t('…')` ([src/core/lang.ts](src/core/lang.ts)), add it to each [src/lang](src/lang) dictionary, and run `node tools/lang.mjs`.

## Run it

    npm install
    npm run dev

That is all: the finished city is in `public/`. It needs a browser with WebGPU or WebGL 2.

    npm run build          # type-check and build northern SF in dist/
    node tools/area.mjs --dist  # check the production map in Chrome
    npm run check          # types
    npm run robot          # a robot rider that looks for places to get stuck, 2 to 4 minutes (needs Google Chrome)

Deploy only `dist/`. [tools/region.mjs](tools/region.mjs) selects the tiles, rebuilds the street graph and its references, and trims search, shops, buildings, trees and street furniture before compression. The build retains shared assets, regional terrain, background maps, bridge geometry and some citywide feature layers. The development server still reads the original files from `public/`.

Keys: W go, A D steer, S or Space brake and then back up, Shift kick, drag to look, M map, T phone (call a Waymo), Esc pause, G hold on to a cable car.

## Make your neighborhood right

You know your block better than any laser scan does.

- **No code:** [say what is wrong or missing](https://github.com/asadbekdev/ride-around-sf/issues/new?template=my-street.yml) on a street you know.
- **A little code:** one command turns any building in the city into a small file you can edit: `npm run building -- 37.75985,-122.42115 "Corner House"`. [How it works](docs/your-building.md).

[![Before and after](docs/your-building.jpg)](docs/your-building.md)

More in [CONTRIBUTING.md](CONTRIBUTING.md).

## How it is built

three.js (WebGPU, with WebGL 2 as fallback), TypeScript, Vite. No game engine.

| | |
|---|---|
| `src/core/` | the world, the ride, loading, keeping it smooth |
| `src/features/` | one folder for each thing in the city: houses, trees, cable cars, sounds, gas stations ... |
| `public/world/` | the city in 256 m tiles |
| `pipeline/` | Python: from open data to those tiles |
| `tools/` | pictures, measurements, the robot rider |
| `server/` | the small server that keeps the record of rides on ridearoundsf.com; the game runs without it |

Start with [docs/HOW.md](docs/HOW.md): the data format and the rules the agents worked by. Then there is one short page for each part in [docs/](docs).

## Use the city

`public/world/` holds streets with their real widths, building outlines with heights, kinds and years, ground, trees and street furniture. Reading a tile takes a few lines: see `unpack()` in [pipeline/common.py](pipeline/common.py) and [src/core/tile.ts](src/core/tile.ts). 0.0 is at 37.7700, -122.4376; x is east, z is south, in metres.

## Another city

Nobody has done it yet, so expect work. It should be possible wherever there is OpenStreetMap and a laser survey.

1. `pipeline/common.py`: the origin and how many tiles there are. `pipeline/fetch.py`: the box and where the data comes from. Streets and terrain come from sources for the whole world; building outlines, trees, parcels and building years come from San Francisco's own open data and need a counterpart in your city.
2. `python3 -m venv .venv && .venv/bin/pip install -r pipeline/requirements.txt`, `.venv/bin/python pipeline/fetch.py`, then `pipeline/x_heights.py` (see its head) and `pipeline/all.sh`.
3. What makes it San Francisco is separate: landmarks, bridges, cable cars, streetcars, the way the houses look, fog, names and stories, each in its own folder in `src/features/`. Leave them out and put your own in.

If you try it, open an issue. I would love to see it.

## Licences

Code: [MIT](LICENSE). City data: [ODbL](DATA-LICENSE.md), because it is made from OpenStreetMap (© OpenStreetMap contributors). Textures, models, sounds and fonts keep their own open licences, all listed in [public/credits.json](public/credits.json).

Not connected with any scooter company or with the City of San Francisco.
