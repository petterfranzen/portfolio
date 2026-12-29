# Portfolio — Section 9

Petter Franzén's portfolio: an engineering manager's lab. One page of plain,
vertically scrolling sections, each shown a different way, plus a second
page at `/how-this-was-built/` that explains the crew behind it. No framework.

- **Hero** — the name, titles, one line of pitch, LinkedIn, and three numbers
  that each lead to a section: the page in 30 seconds.
- **01 Section 9** — the loop as a five-step flow, the crew as a list (from
  `content/crew.json`) and the rules as a checklist.
- **02 Flight Tracker** — a simulation over the app's own map, three
  architecture facts as pills and the link out, then a line and a link for
  Dinner planner, the other live app.
- **03 Experiments** — the two games taken further (`content/featured.json`), each
  shown on a desktop and a phone, then the rest of the pool as a thumbnail grid
  (the liked ones first; "Show all" adds the others and the languages tried).
- **Sign-off** — one line and LinkedIn.

Printed, the main page is a one-sheet summary without pictures.

Rewritten 16 Dec 2026: the earlier five-act version pinned sections and
scrubbed them sideways on scroll, which ground to a halt on real devices.
No content is pinned now, and the smoke test checks that scroll frames stay
fast.

## Motion

Both pages open on a neon Stockholm (`src/build/scene.ts`, inline SVG drawn at
build time from a fixed seed). Its layers, the specks behind the page, the big
section numbers and the aircraft over the map move at different rates on
scroll. All of it is CSS scroll-driven animation of `transform` and `opacity`,
so it runs off the main thread. `src/scene.ts` adds a slight lean towards the
mouse. Browsers without scroll timelines and visitors with reduced motion get
the same page standing still, with nothing hidden.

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
clock. The file is part of the site, so it works when the app is down and calls
nothing outside. It is fetched when the map comes near the window, stops when it
is out of view, has a pause button, and waits for a press under reduced motion.
Before that, and without JavaScript, `flight-still.svg` shows one moment of it.

## Weight

The smoke test fails when a visit weighs more than `BUDGET` in
`tests/smoke.spec.mjs` allows: to open the page, to scroll all of it, and in
scripts.

## Tech

**Vite + vanilla TypeScript**, no UI framework. Scripts do three
things: the theme switch (through the View Transitions API where it exists), the
hero's lean towards the mouse and the simulated flights. The top
bar is opaque, without a backdrop blur, and off-screen pool tiles use
`content-visibility: auto`, so scrolling stays cheap. No third-party runtime
requests.

## Project structure

```
index.html                     The portfolio page
how-this-was-built/index.html  The prose page about the crew
src/style.css                  All styling, both themes
src/main.ts                    Entry point: the theme switch
src/page.ts                    The prose page's entry point
src/theme.ts                   Theme and view transitions, shared by both pages
src/experiments.generated.json Generated at build time; do not edit by hand
scripts/build-experiments.mjs  Builds that list from ghost-in-the-machine
content/crew.json              The Section 9 agents and their lines
vite.config.ts                 Bakes content into the HTML at build time
content/featured.json          The games shown large, one line each
src/replay.ts                  Plays the simulated flights
scripts/capture-*.mjs          Retake the pictures
scripts/make-flights.mjs       Invents the flights over the map
public/apps/                   Flight Tracker: its map, the simulated flights, the still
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

- Dark and light themes; the toggle is in the top bar and shared between the
  two pages. Lighthouse figures in [`docs/lighthouse.md`](docs/lighthouse.md)
  are from the earlier five-act version and need re-running.
- Keyboard focus is always visible; the skip link goes to the content; phone
  tap targets are at least 44 px and phone copy at least 16 px.
- Content is never pinned. `prefers-reduced-motion: reduce` also drops the
  theme cross-fade and smooth anchor scrolling.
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
