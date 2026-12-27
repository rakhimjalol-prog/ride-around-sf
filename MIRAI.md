# Mirai Traffic School's copy

This is a copy of [Ride Around SF](https://github.com/asadbekdev/ride-around-sf) by asadbekdev, played in a frame at https://www.miraitrafficschool.com/ride-around-sf. Everything below is what differs from the original; the rest is the original game.

## What is changed
- **Northern San Francisco only:** `src/core/area.ts` (the box), `tools/region.mjs` (the build ships only the 565 tiles inside it), `tools/area.mjs` (the check). The map, search, places, stories and the rider all stop at the box.
- **`index.html`, the second script:** opened on its own (not on localhost), the game goes to the Mirai page; `?direct` stays, for trying a deployment. In the frame, the game's counter (`window.oa`, called by `src/core/count.ts`) hands every event to the page.
- **`src/core/log.ts`:** the original's own ride record is off here (it posts to a server this copy does not have).
- **Car lessons:** the hatchback carries Mirai decals (`src/features/cars/branding.ts`); the game checks the driver against speed limits and road rules and hands out training tickets (`src/features/journey/driving.ts`, `road-rules.ts`, `ticket.ts`, `src/core/lanes.ts`); Practice (K) has school bus, ambulance, fog, school zone and no-turn-on-red drills. Keys and drills: README, "Car lessons". Rules and sources: `docs/driving-rules.md`.
- **Billboards:** `src/features/billboards/` puts four Mirai Traffic School boards (two-sided, 48 by 14 feet, lit at night, the pole solid) by I-80 on 4th Street, at Harrison and 1st by the Bay Bridge ramps, on Lombard Street and on Van Ness Avenue. Each stands on open ground with nothing built, no road and no tree under the board; to add one, give its pole, the ground height, which way it runs and its line in `BOARDS`, and look at it from the street.
- **Touch screens:** no record or phone button; in the car no Kick or Off (the scooter's), the signals by the thumbs (left over steer, right over Go), Park over Back, lights and Practice in the row at the top (`src/features/journey/driver-panel.ts`, the end of `style.css`). A touch acts when it lands, so a signal works while the other thumb holds Go. After a crash, "Exchange info & help" is a button there (it says to stop first while the car moves), and the ticket says tap instead of I. With a keyboard the bar is as it was.
- **Starts in the car:** `src/features/cars/index.ts` puts every ride in the hatchback when one comes down in the city (V switches to the scooter when stopped). `?vehicle=scooter` starts on the scooter; `?view=driver` starts in the driver's seat.
- **`vercel.json`:** build, `noindex`, and which sites may put the game in a frame.

## Deploying (Vercel)
This copy is the `main` branch of rakhimjalol-prog/ride-around-sf, imported as the Vercel project `ride-around-sf` (only the app at the top of the repo, not `server/` or `pipeline/`) in the same team as the Mirai site; `vercel.json` holds the build settings. Node 22.x. A push to `main` deploys it to https://ride-around-sf.vercel.app, which is what `NEXT_PUBLIC_RIDE_SF_URL` holds in the Mirai project; renaming the Vercel project changes that address. The project's Firewall must not challenge visitors (Attack Mode, Bot Protection on Challenge): in the frame, Vercel's checkpoint stands where the game should be. A build takes seconds and makes about 81 MB in ~855 files; a visit on a computer loads about 60 MB, on a phone much less.

**Caching:** the build ends with `tools/release.mjs dist`, as the original's Dockerfile does: `index.html` gets `<base href="/r/<id>/">`, where `<id>` is a hash of the whole build, so every file a release loads has an address only that release uses. `vercel.json` rewrites `/r/<id>/…` to the files at the top and lets browsers keep them for a year; `index.html` itself is checked on every visit, so a new release is seen at once. A second visit asks for about 18 files instead of about 355. Unlike the original's Caddyfile, Vercel cannot tell the current `<id>` from an old one: a page opened before a release gets the new files under its old addresses and keeps them. That only matters after a rollback to an older deployment. Check after a deploy: `curl -sI https://ride-around-sf.vercel.app/r/<id>/world/graph.bin` (the `<id>` is in the page's `<base>`) must say `immutable`.

## The page and the game
- Page to game: `{ type: 'mirai:hello' }`, posted to the game's origin until it answers.
- Game to page: `{ type: 'ride-sf:ready' }`, then `{ type: 'ride-sf:event', name, facts }` for each event (names and facts: `docs/count.md`). Events from before the hello wait, 200 at most.
- "End ride": the page posts `{ type: 'mirai:end' }`; the game says what it says on `pagehide` (`ride_ended`, or `left:…`) and answers `{ type: 'ride-sf:bye' }`, and only then does the page take the frame away. The game is on another site than the page (vercel.app), so what the frame says as it is removed never arrives.
- The game answers only these origins: www and the bare domain of miraitrafficschool.com, the Mirai site's `dev` branch on Vercel (`miraitraffic-05-git-dev-rakhimjalol-9896s-projects.vercel.app`, open only to members of its Vercel team), and localhost. Keep that list in `index.html` and `frame-ancestors` in `vercel.json` the same.
- The page decides with the visitor's analytics consent what is sent on to PostHog.

## Taking in the original's updates
`git fetch upstream && git merge upstream/main` (remote `upstream` is asadbekdev/ride-around-sf). Expect conflicts in the files above, most of all in the car lessons, which touch the original's car, traffic, ground, light and journey files. Afterwards: `npm run check`, `npx vite build`, and `node tools/area.mjs --dist`.

## Licences
Code: MIT (`LICENSE`). City data: ODbL, © OpenStreetMap contributors (`DATA-LICENSE.md`). Pictures, models and sounds keep their own licences, listed in `public/credits.json` and shown in the game under "Thanks to". Keep all three files and that list, and keep naming OpenStreetMap on the page.
