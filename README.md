# Portfolio — Section 9

Petter Franzén's portfolio: an engineering manager's lab, seen from the air. The
page opens over Scandinavia at night with aircraft crossing it, and scrolling
moves the camera down through the work. A second page at `/how-this-was-built/`
explains the crew behind it. No framework.

- **Opening** — the name, titles, one line of pitch and both live apps.
- **Flight tracker** — the camera comes down over the map; three architecture
  facts and the link out.
- **Dinner planner** — over the city, with an example week.
- **Two games** — the ones taken further (`content/featured.json`).
- **Experiments** — the pool as a thumbnail grid, the liked ones first; "Show
  all" adds the others.
- **Section 9** — the loop, the crew (from `content/crew.json`) and the rules.
- **The strip board** — reviewed pull requests to these projects, as an air
  traffic controller's flight strips moving from built to review to landed.
- **Sign-off** — LinkedIn and GitHub.

Printed, the main page is a one-sheet summary without pictures.

## The scene

`src/airspace.ts` draws the map and the aircraft in WebGL 2 on one fixed canvas,
without a library. Sections marked `data-view` let it show through, and
`src/views.ts` says where the camera is for each, on a phone and on a wide
screen. The page itself scrolls normally: nothing is pinned.

- It rests when an opaque section covers it, when the tab is hidden and when the
  visitor pauses it, and draws at half rate when nobody is scrolling.
- A device that cannot keep up gets fewer pixels.
- With reduced motion, without JavaScript, without WebGL 2 or when a file fails
  to load, the pictures in `public/scene/` stand in.
- The simulated traffic is described below, and the page says that it is one.

Headings are set in Tektur and text in B612, both under the SIL Open Font
License and served from this site. `src/fonts/README.md` says how they were
trimmed and how to change the heading font.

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

`content/crew.json` holds the agents, retired on 29 December 2026, and one line each about what they did,
written from the briefs in
[agent-manager](https://github.com/petterfranzen/agent-manager) (`agents/`).

`vite.config.ts` runs a small plugin at build time that bakes all of it into
the HTML: the featured games, the pool tiles with their "liked" badges, the
language chips, the crew list, and every
count on the page, including the "four" in the Section 9 headline. The browser never calls GitHub, and the page reads with
JavaScript off. No numbers in the copy are hand-maintained.

The copy in the Section 9 and Flight Tracker sections is hand-written, and every claim in it comes from a
public repository: agent-manager's `docs/DESIGN.md` and `docs/DECISIONS.md`,
and flight-tracker's `README.md`. Check it against those when they change.

The strip board shows real pull requests. `content/landed.json` says which;
`npm run landed` reads their titles and landing days from the public
repositories' history into `src/landed.generated.json`, which is reviewed and
committed like any other text. The days are real; the movement from built to
review to landed is an illustration of the route each took. Setting `BOARD` to
`false` in `vite.config.ts` leaves the section out.

## Refreshing the pictures

When Switchyard or Sunhouse has changed, one command plays the live games to a
good moment and retakes every picture of them:

```bash
npm run capture:games                 # or: npm run capture:games -- switchyard
```

It takes about three minutes. If a game no longer plays the way the script
expects, it says so and keeps the old pictures. Look at `public/games/` before
committing.

- `npm run capture:map` makes the coastline and city lights the scene is drawn
  from (`public/apps/land.webp`) out of Flight Tracker's map.
- `npm run capture:scene` retakes the stills in `public/scene/`. Run it after any
  change to the scene, the camera or the flights.
- `npm run make:flights` invents the traffic flown over it (see below).
- `npm run capture:card` retakes `public/card.png`, the picture LinkedIn and
  Slack show for a shared link. Its address comes from `SITE` in
  `vite.config.ts`: change that when the domain moves.
- Set `CHROMIUM_PATH` when Playwright's own browser is not installed.

## The simulated flights

The aircraft are invented, and the page says so:
nothing on the page comes from a source of flight data. `scripts/make-flights.mjs`
flies made-up flights between the airports on the map and places beyond its
edges, with ordinary climb, cruise and descent speeds, from a fixed seed, so it
always writes the same `public/apps/flight-replay.json`. The smoke test checks
that. Flights that carry a number start with `SIM-`, which no airline uses.

The file is part of the site, so the scene works when the app is down and calls
nothing outside.

## Weight

The smoke test fails when a visit weighs more than `BUDGET` in
`tests/smoke.spec.mjs` allows: to open the page, to scroll all of it, and in
scripts.

## Tech

**Vite + vanilla TypeScript**, no UI framework. Scripts do two things: the scene
and the strip board's movement. Off-screen pool tiles use
`content-visibility: auto`. No third-party runtime requests.

## Project structure

```
index.html                     The portfolio page
how-this-was-built/index.html  The prose page about the crew
src/style.css                  All styling, and the one-sheet print version
src/main.ts                    Entry point
src/page.ts                    The prose page's entry point
src/airspace.ts                The scene: loading, camera, drawing, resting
src/shaders.ts                 Its WebGL programs
src/views.ts                   Where the camera is for each section
src/board.ts                   Moves the strips
src/fonts/                     The two typefaces and their licences
public/boot.js                 Marks the page before first paint
src/experiments.generated.json Generated at build time; do not edit by hand
scripts/build-experiments.mjs  Builds that list from ghost-in-the-machine
content/crew.json              The Section 9 agents and their lines
vite.config.ts                 Bakes content into the HTML at build time
content/featured.json          The games shown large, one line each
content/board.html             The strip board section
content/landed.json            The pull requests on it
scripts/build-landed.mjs       Reads their titles and landing days
scripts/capture-*.mjs          Retake the pictures
scripts/make-flights.mjs       Invents the flights over the map
public/apps/                   The map, the simulated flights, Dinner planner's drawings
public/scene/                  Stills of the scene
public/games/                  The featured games, mid-game
tests/smoke.spec.mjs           The visitor journey, including the hard rules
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

## Accessibility and motion

- The page is dark only; print is black on white. Lighthouse figures in
  [`docs/lighthouse.md`](docs/lighthouse.md) are from the earlier five-act
  version and need re-running.
- Keyboard focus is always visible; the skip link goes to the content; phone
  tap targets are at least 44 px and phone copy at least 16 px.
- Content is never pinned. `prefers-reduced-motion: reduce` gives stills and drops
  smooth anchor scrolling. The moving scene has a pause button.
- With JavaScript off the page reads the same; all content is in the HTML.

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
