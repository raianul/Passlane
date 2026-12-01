# Passlane

A top-down driving game in the browser that scores you like a driving test.
You follow on-screen directions ("In 80 m, turn right") through the town of
Lindenau and earn points for driving by the rules (German StVO), and lose
points for faults.

- 7 levels, 3 routes each, following the topics of the German theory test
  (behaviour in traffic, road signs, priority, danger, environment,
  technology, operating the vehicle), plus exam practice
- Low or high traffic, chosen after the region

Built with Phaser 3, TypeScript, Vite and Vitest. No backend: progress is
saved in the browser.

## Requirements

- **Node.js 23.6 or newer.** The map build runs the TypeScript map scripts
  directly.
- **npm 11 or newer.** npm 10.9 crashes on this project's dependencies
  ("reading 'edgesOut'"). If you have an older npm, use `npx npm@11`
  instead of `npm` for the install.

## Run it

```bash
npm install          # or: npx npm@11 install
npm run dev          # starts the game at http://localhost:5173
```

Open http://localhost:5173 and press Enter through the title, region and
traffic screens (Low or High traffic) to the level select. Esc on the level
select goes back to change the traffic.

### Controls

| Key | Action |
|---|---|
| W | Accelerate (hold longer to press the pedal further) |
| A / D | Steer |
| Space or S | Brake |
| ← / → | Left / right indicator |
| ↑ | Hazard lights |
| L | Low beam |
| E | Engine on / off (when stopped) |
| H | Handbrake |
| R | Drive / reverse (when stopped) |
| T | Warning triangle (after a breakdown) |
| V | Camera view (car-up / north-up) |
| Esc | Pause |

### Developer URLs

These only work with `npm run dev`:

| URL | What it does |
|---|---|
| `?unlockAll` | Every level, route and exam practice can be started |
| `?map=l3-r2` | Drives one map straight away (any file name in `src/maps`, without `.tmj`) |
| `?map=town` | Drives the town on its own, without a route |
| `?map=l3-r2&traffic=high` | The same map in high traffic |

## Build

```bash
npm run build        # typecheck, then a production build into dist/
npm run preview      # serves dist/ locally to check the build
```

`dist/` is a static site: it can be hosted on GitHub Pages, Netlify or
Vercel as it is.

### GitHub Pages

`.github/workflows/deploy.yml` builds the game and publishes it on every
push to `main` (also by hand: Actions → Deploy to GitHub Pages → Run
workflow). In the repository, Settings → Pages → Source must be set to
**GitHub Actions**. The game is then at
`https://<user>.github.io/<repository>/`. The developer URLs don't work
there: a published game starts at level 1, like a new player's.

## Checks

Run all three before committing:

```bash
npm run typecheck    # tsc --noEmit
npm run lint         # ESLint
npm run test         # Vitest, about 3 to 4 minutes
```

The tests drive every route from start to finish with a rule-abiding test
driver, in low and in high traffic, so they take a few minutes.
`npm run test:watch` re-runs tests as you edit.

## Maps

The maps in `src/maps/*.tmj` are generated. Don't edit them by hand; change
the scripts and rebuild:

- `scripts/towns/eu-de.ts`: the town of Lindenau (roads, junctions, zones,
  signs), shared by every route
- `scripts/maps/<name>.ts`: one route each (its traffic, people, start and
  finish)
- `scripts/roads/builder.ts`: the road builder that turns these into maps

```bash
npm run maps:build           # rebuild every map
npm run maps:build l3-r2     # rebuild one map
```

## Project layout

```
src/core/      game logic without Phaser: car, rules, scoring, routes, traffic
src/game/      Phaser scenes, rendering, HUD and input
src/regions/   per-region rules, scoring, levels (eu-de)
src/i18n/      English and German text
src/maps/      generated maps
scripts/       map scripts and the road builder
tests/         Vitest tests
```

`CLAUDE.md` describes the design and the conventions in detail (how rules,
maps, traffic and scoring work).
