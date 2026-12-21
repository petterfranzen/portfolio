# Portfolio — Section 9

Petter Franzén's portfolio: an engineering manager's lab. One page of plain,
vertically scrolling sections, each shown a different way, plus a second
page at `/how-this-was-built/` that explains the crew behind it. No framework.

- **Hero** — the name, titles, one line of pitch and three numbers (agents,
  experiments, languages).
- **01 Section 9** — the loop as a five-step flow, the crew as a list (from
  `content/crew.json`) and the rules as a checklist.
- **02 Flight Tracker** — one large capture of the live app, three architecture
  facts as pills and the link out.
- **03 Experiments** — the projects the agents are improving now as two large
  cards, the rest of the pool as a thumbnail grid (first eight, then "Show
  all"), and the languages tried as chips.
- **Sign-off** — one line and LinkedIn.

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

Two things must not go stale by hand: the nightly experiments and the numbers
shown in acts 1–2. Both come from data, not from typing in this repo.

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
the HTML: the featured cards (`FEATURED` in the plugin), the pool tiles with
their "liked"/"reviewed" badges, the language chips, the crew list, and every
count on the page, including the "four" in the Section 9 headline. The browser never calls GitHub, and the page reads with
JavaScript off. No numbers in the copy are hand-maintained.

The copy in the Section 9 and Flight Tracker sections is hand-written, and every claim in it comes from a
public repository: agent-manager's `docs/DESIGN.md` and `docs/DECISIONS.md`,
and flight-tracker's `README.md`. Check it against those when they change.

## Tech

**Vite + vanilla TypeScript**, no UI framework. The only script behaviour is
the theme switch (through the View Transitions API where it exists). The top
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
public/apps/                   Captures of the live Flight Tracker, three widths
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
- Nothing moves on scroll. `prefers-reduced-motion: reduce` also drops the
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

Runs on the same home NAS as the other projects, as a container: CI builds an
image and pushes it to GHCR, the NAS pulls it — the same pipeline flight-tracker
and docker-monitor use. See [`deploy/README.md`](deploy/README.md).

The page is entirely static now; the Lab and its `/lab-api/` proxy are gone
with the earlier landing page. The image is still built and published the same
way, so the deploy path did not change.

How a deploy is triggered: merging a PR to `main` runs `docker-publish.yml`,
which builds the image and pushes exactly one immutable tag, `sha-<short>`
(`latest` is not published). The job runs in the `production` environment, so
the repo's deployment-branch rule (`main`) applies as well as the workflow's
own `main`-only trigger. The NAS runs the tag you name: set `IMAGE_TAG` to the
`sha-<short>` from that run and `docker compose up -d` (see
[`deploy/README.md`](deploy/README.md)). Nothing on the NAS is rebuilt, and no
moving tag is involved.
