# Portfolio

Petter Franzén's portfolio, at [marblehouse.tech](https://marblehouse.tech). The
page is one fall: it opens on his name, cut out of a black plate with the dusk
behind it. Scrolling flies through a letter, down through the clouds, over the
map, over the roofs of Stockholm, down through a house floor by floor, and into
the rock. No framework.

- **11 000 m, the name.** What he does, GitHub and LinkedIn, on the first screen.
- **7 000 m, Flight Tracker.** Its own map, tilted under you, with simulated aircraft.
- **900 m, the city and the house.** One person, four agents, one loop: a house
  cut open, with the rules on the roof, an agent on each floor
  (`content/crew.json`) and the coordinator at the street door.
- **Under the street, the workshop.** The two games in work now
  (`content/featured.json`), and smaller things on the bench (`content/bench.json`).
- **The rock.** Every experiment, the liked ones large.
- **Bedrock.** The latest merged work, then GitHub and LinkedIn as tall as the window.

`/how-this-was-built/` explains the crew behind it. Printed, the main page is a
one-sheet summary without pictures.

**To change a project,** edit its entry in `content/`: title, line, links.
`content/bench.json` holds Dinner planner.

## Motion

Each act has a *stage* and a *body*. The stage is scenery: `aria-hidden`, sticky
for the length of its act. The body holds the words and only ever scrolls.
Scrolling is always the browser's own.

Everything moves by CSS scroll-driven animations of `transform` and `opacity`,
which run off the main thread. Browsers without them get the same keyframes,
held at the right point by `standIn()` in `src/world.ts`. Loops rest while
their act is off screen. With reduced motion every act is a still picture.

There is one theme. The page is lit by one sunset, and a light version would
have been a different page.

## The artwork

Every picture of the world is original and made by code in `scripts/art/`, run by
hand; the results in `src/world/` are committed, so a build never renders anything.

| Script | Makes | Needs |
| --- | --- | --- |
| `sky.mjs` | the dusk and the clouds, ray-marched | Playwright's Chromium |
| `city.py` | the skyline and the near roofs, path-traced | `pip install bpy` |
| `house.py` | the rooms, the roof, the workshop, the rock | `pip install bpy` |
| `letters.py` | the plate's letters and the trimmed fonts | `fonttools`, `brotli`, `skia-pathops` |
| `pack.py` | `src/world/*.webp` from the renders | `pillow` |

The typefaces are Anybody and Archivo, both under the Open Font License (`src/fonts/`).

## How the build-time content works

Two things must not go stale by hand: the experiments and the numbers on the
page. Both come from data, not from typing in this repo.

`scripts/build-experiments.mjs` runs as `prebuild`. It makes public reads of
[ghost-in-the-machine](https://github.com/petterfranzen/ghost-in-the-machine):
the `nights/` directory listing (which nights exist) and each night's
`nights/<folder>/night.json` (date, language, idea, verdict). A night without a
`night.json` falls back to its row in the older `LOG.md` table. Each night also
gets a `standing` — liked, reviewed or pending — read off its verdict — and a
`thumbnail` when a screenshot is committed at `public/nights/<folder>.webp`
(640×400 WebP, served from this site; a night without one gets a text tile).
The result is `src/experiments.generated.json`. That file is committed, so an
offline build still ships a list; if the reads fail the script keeps the
committed copy and warns rather than failing the build. Set `GITHUB_TOKEN` to
lift the anonymous API rate limit. The Docker image build sets `EXPERIMENTS_OFFLINE=1`
and skips the reads, so production ships exactly the committed, reviewed list;
the nightly strip PRs keep it current.

`content/crew.json` holds the agents and one line each about what they do,
written from the briefs in
[agent-manager](https://github.com/petterfranzen/agent-manager) (`agents/`).

`vite.config.ts` runs a small plugin at build time that bakes all of it into
the HTML: the projects, the pool tiles, the languages, the house, and every
count on the page, including the "four" in "four agents". The browser never calls GitHub, and the page reads with
JavaScript off. No numbers in the copy are hand-maintained.

"Latest merged" is `src/merged.generated.json`: the newest merged pull request in
each public repository, with its date. `npm run merged` rewrites it. A build
never fetches it, so what ships is what was reviewed.

The copy about the agents and Flight Tracker is hand-written, and every claim in it comes from a
public repository: agent-manager's `docs/DESIGN.md` and `docs/DECISIONS.md`,
and flight-tracker's `README.md`. Check it against those when they change.

## Refreshing the pictures

When Switchyard or Sunhouse has changed, one command plays the live games to a
good moment and retakes every picture of them:

```bash
npm run capture:games                 # or: npm run capture:games -- switchyard
```

It takes about three minutes. If a game no longer plays the way the script
expects, it says so and keeps the old pictures. Look at `public/games/` before
committing.

- `npm run capture:map` photographs Flight Tracker's map, without its aircraft.
- `npm run make:flights` invents the traffic flown over it (see below).
- `npm run capture:card` retakes `public/card.png`, the picture LinkedIn and
  Slack show for a shared link. Its address comes from `SITE` in
  `vite.config.ts`: change that when the domain moves.
- Set `CHROMIUM_PATH` when Playwright's own browser is not installed.

## The simulated flights

The aircraft over Flight Tracker's map are invented, and the caption says so:
nothing on the page comes from a source of flight data. `scripts/make-flights.mjs`
flies made-up flights between the airports on the map and places beyond its
edges, with ordinary climb, cruise and descent speeds, from a fixed seed, so it
always writes the same `public/apps/flight-replay.json`. The smoke test checks
that. Flights that carry a number start with `SIM-`, which no airline uses.

`src/replay.ts` draws that half hour on a canvas, 60 times faster than the
clock: map, radar sweep and aircraft in one opaque layer. The file is part of the
site, so it works when the app is down and calls nothing outside. It is fetched
when the map comes near the window, stops when it is out of view or the page is
being scrolled, has a pause button, and waits for a press under reduced motion.
Before that, and without JavaScript, `flight-still.svg` shows one moment of it.

## Weight

The smoke test fails when a visit weighs more than `BUDGET` in
`tests/smoke.spec.mjs` allows: to open the page, to scroll all of it, and in
scripts.

## Tech

**Vite + vanilla TypeScript**, no UI framework. Scripts do four small things: the
altimeter in the bar, the simulated flights, resting what is off screen, and the
stand-in for browsers without scroll-driven animations. No third-party requests.

## Project structure

```
index.html                     The page
how-this-was-built/index.html  The second page
content/                       The crew, the games, the bench
src/style.css                  All styling and motion
src/world.ts                   Altimeter, resting, the stand-in
src/replay.ts                  The simulated flights
src/build/                     Scenery written into the HTML at build time
src/world/                     The rendered pictures
src/*.generated.json           Written by scripts; do not edit by hand
vite.config.ts                 Bakes the content into the HTML
scripts/art/                   Renders the pictures
scripts/build-*.mjs            Read the experiments and the merged work
scripts/capture-*.mjs          Retake the screenshots
scripts/make-flights.mjs       Invents the flights over the map
tests/smoke.spec.mjs           The visitor's journey, including the hard rules
```

## Running locally

```bash
npm install
npm run dev
```

Other scripts:

```bash
npm run build            # generate the night list, type-check, build into dist/
npm run preview          # serve the production build locally
npm run test:lab         # the smoke test, against a running preview
npm run test:headers     # nginx headers + CSP vs every page's scripts
node tests/serve-dist.mjs  # serve dist/ with the nginx headers, as CI does
npm run experiments:check  # fail if the committed night list is stale
```

The smoke test needs a server: `npm run build && npm run preview`, then in
another shell `PORTFOLIO_URL=http://localhost:4173 npm run test:lab`.

## Accessibility

- The scenery is hidden from screen readers; the name is a real heading.
- Keyboard focus is always visible and on screen; the skip link goes to the
  content; phone tap targets are at least 44 px and phone copy at least 16 px.
- Links in the menu land on the words, clear of the bar.
- With JavaScript off the page says the same.

## Continuous integration

Every pull request runs `.github/workflows/ci.yml`: `tsc` and a production
build, then `npm run test:headers` (the nginx headers, and every script in
every built page checked against the CSP's `script-src`), then the smoke test
against `dist/` served by `tests/serve-dist.mjs`, which sends the same headers
nginx does — so a script the CSP would block fails the build.
Publishing the image stays a separate workflow, `docker-publish.yml`, and it
runs only on a push to `main` — never on a branch, a tag or a manual dispatch.

## Deployment

Runs on the Hetzner server next to flight-tracker, as a container: CI builds an
image, pushes it to GHCR, and the server pulls it. See
[`deploy/README.md`](deploy/README.md).

How a deploy is triggered: merging a PR to `main` runs `docker-publish.yml`,
which builds the image and pushes exactly one immutable tag, `sha-<short>`
(`latest` is not published). The job runs in the `production` environment, so
the repo's deployment-branch rule (`main`) applies as well as the workflow's
own `main`-only trigger. The server picks
up that tag by itself within a few minutes.
