# Passlane: Safe Driving Browser Game

A top-down 2D browser game where the player drives a car and is scored on
following **textbook traffic rules**, like a driving test. There are no
passengers, missions or chaotic traffic. On-screen directions tell the player
where to go ("In 80 m, turn right"), and the player earns points for correct
driving and loses points for faults.

- **V1:** EU, using German rules (StVO): right-hand traffic, km/h
- **V2:** Bangladesh (BRTA rules): left-hand traffic, km/h
- **Later:** US and other countries

The player picks a region at the start. **Everything region-specific comes from
config, never from code.**

## Tech stack

- Phaser 3 + TypeScript (strict mode) + Vite
- Vitest for unit tests
- Tiled (`.tmj` JSON) for maps
- Static hosting (GitHub Pages, Netlify or Vercel). No backend in V1.

## Commands

```bash
npm install
npm run dev        # Vite dev server
npm run build      # production build into dist/
npm run test       # Vitest
npm run lint       # ESLint
npm run typecheck  # tsc --noEmit
npm run maps:gen   # regenerate src/maps/test-loop.tmj (dev sandbox) from scripts/gen-test-map.mjs
npm run maps:build # build every scripts/maps/*.ts (road builder) into src/maps/ (add a name to build one)
```

npm 10.9 crashes on this project's dependency tree ("reading 'edgesOut'");
use npm 11+ (`npx npm@11 install` works without a global upgrade).

Before saying a task is done, run `typecheck`, `lint` and `test`.

## Architecture

```
src/
  core/        # Pure TypeScript game logic. NO Phaser imports here.
    sim/       # car physics, fixed-timestep loop, world model
    rules/     # rule checkers (one file per rule family)
    scoring/   # score, fault log, pass/fail
    route/     # navigation, route instructions, rerouting
    progression/ # pass rules, stars, unlocking (no localStorage access here)
    events/    # scripted hazard events and decision moments
  regions/
    eu-de/     # rules.json, scoring.json, signs/, strings/
    bd/        # (V2)
  game/        # Phaser layer: scenes, rendering, input, HUD
    scenes/    # Boot, RegionSelect, Menu, LevelSelect, Drive, Results
    hud/       # navigation panel, score, speed, indicators, fault log
  maps/        # Tiled maps (.tmj) and tilesets
  i18n/        # string tables; all UI text uses keys
tests/         # Vitest tests, mirroring src/core
```

### Core rules

1. **`src/core` must never import Phaser.** It takes inputs (steering,
   throttle, brake, indicator) and world state, and returns new state plus
   rule events. That keeps the logic testable without a browser.
2. **Phaser only renders and reads input.** Scenes call into `core` and draw
   the result. Game rules are never decided inside a scene.
3. **Fixed timestep simulation** (60 Hz), separate from rendering.
4. **Internal units are meters, seconds and m/s.** Convert to pixels and to
   km/h or mph in exactly one place each.
5. **No hard-coded driving side.** Use `region.drivingSide` (`"right"` or
   `"left"`) and the lane direction data from the map. If code says
   "right lane" or "left turn crosses traffic", it must derive that from the
   region. Bangladesh (V2) must work by swapping config and maps, not by
   rewriting logic.
6. **Renderer-independent world model.** Tiled maps are parsed into a core
   world model (lanes, markings, signs, signals, junctions, zones). Renderers
   draw that model; they never read Tiled data or Phaser tilemaps directly.
   Signs and signals store the direction they face. This keeps a later 3D
   cockpit view possible without changing rules, scoring or maps.
7. **The HUD reads only core state** (score, faults, navigation, speed,
   indicators), so any view can reuse it.

## Camera (top-down view)

Default mode is **car-up with delayed rotation**; north-up is a setting.

- The camera follows the car. During a turn the map stays still and the car
  visibly rotates, so the player sees the turn.
- After the turn, once the car has left the junction area and stayed
  roughly aligned with the new lane for a short moment, the map rotates
  smoothly (about 0.5 s) until the new road points straight up.
- The target angle comes from the **lane direction in the map**, not the
  car's exact heading, so steering wiggles never rotate the view. The lane
  direction is averaged over a few meters, because curves are stored as
  short straight pieces and would otherwise turn the view in steps.
- The view starts following when the car is within 12° of the road for the
  delay, and keeps following until it is more than 30° off (hysteresis), so
  it doesn't stop and restart mid-bend.
- Rotation eases in and out (eased target plus a critically damped spring),
  and the render layer interpolates the angle between sim steps.
- Lane changes: no rotation. Roundabouts: no rotation inside, one rotation
  after the exit. Gentle curves without a junction: the view follows the
  road direction slowly. Reversing and parking: rotation frozen.
- The HUD never rotates.
- Timing values (delay, rotation duration) are constants in one camera
  config, tuned by playtesting.

## Region config

`src/regions/regions.json` lists the regions in the order the region
select shows them, each `available` or `coming-soon`; an available region
needs a complete folder (checked at start-up). Its name and description
are the i18n keys `region.<id>.name` and `region.<id>.detail`. The choice
is remembered in `localStorage`.

Each region folder holds:

- `rules.json`: driving side, speed units, default speed limits per zone,
  which side has priority at unsigned junctions (`priorityFromSide`),
  enabled rules and their parameters (for example `turnOnRed: false`,
  `giveWayToRight: true`, `zebraAtSignals: false`)
- `scoring.json`: points per event and severity
- `progression.json`: pass thresholds, star thresholds, exam rules (see
  "Progression")
- `levels/`: level and route definitions (which map, which rules are active,
  scripted events, decision moments). `levels/levels.json` lists the levels
  in order, each with `topicKey` and exactly `routesPerLevel` routes
  (`id`, `map` = file name in `src/maps`), or none while not built yet.
  An `exam` list holds the exam practice routes (mixing all levels); one is
  picked at random each time (never the one just driven), and runs are
  judged by the exam rules in `progression.json`.
- `signs/`: sign sprites and their IDs
- `strings/`: localized UI text and fault explanations

Every rule entry should cite its source, for example `"source": "StVO §26"`.
**Do not invent traffic rules.** If you aren't sure a rule is correct for the
region, leave it out and add a `TODO(rules):` comment for the human to check.

## Map model (Tiled object layers)

- `lanes`: polylines with a travel direction, lane ID and road ID
- `markings`: line segments of type `solid`, `dashed`, `double-solid` or `stop-line`
- `crossings`: `zebra` or `signal` (crosswalk with a pedestrian light)
- `pedestrians`: pedestrians who use a crossing, and when they appear
- `vehicles`: other traffic, each with a fixed path of lanes
- `signals`: traffic lights with a phase group ID
- `signs`: sign ID, position, and the lanes it applies to
- `zones`: speed-limit polygons
- `junctions`: junction areas with a priority type (`signals`, `priority-road`, `give-way-right`)
- `route`: waypoints and the required lane before each turn

Conventions (parser: `src/core/world/tiled.ts`):

- Map property `pixelsPerMeter` (float) sets the scale of Tiled pixels.
- Lane polylines are in **travel order**; the object name is the lane ID;
  properties `roadId` (string) and `width` (float, m); optional `kind`:
  `car` (default), `cycle-lane` (Radfahrstreifen), `protective-strip`
  (Schutzstreifen), `parking` (a strip along the kerb for parked cars) or
  `shoulder` (a motorway's hard shoulder, builder road option `shoulder`;
  its broad edge line is drawn only, so pulling onto it is no solid-line
  fault). Bike lanes are roadway but not car lanes: routing, lane
  matching and turn rules use car lanes only. `motorway: true` marks a
  motorway carriageway or ramp lane (verge instead of pavement; motorway
  rules).
- Lane groups connect at junctions, and also where lanes meet end to start
  without one (a seam, `src/core/world/graph.ts`): an on-ramp feeding an
  acceleration lane, a deceleration lane leading into an exit ramp. A lane
  that leads nowhere at a seam is an acceleration lane (merge before its
  end); the planner calls these moves `merge`, `exit` or `continue`.
- A marking with `bikeEdge: true` is the edge of a bike lane; crossing it is
  not a lane change (the bike-lane rule judges driving in it).
- A marking's Tiled object type is its marking type; optional `width` (m).
- Junction polygons have a `priority` property. A `signals` junction also
  has `greenSeconds` and optional `amberSeconds`, `redAmberSeconds`,
  `allRedSeconds`: a fixed-time plan where the signal groups (by name) take
  turns. A junction where a roundabout's arm meets its circle has
  `roundabout` (the roundabout's name); the `roundabouts` layer has a point
  at each one's centre, named by it, with `islandRadius` (m).
- A signal is a point with `junction`, `group`, `stopLine` (name of a
  `stop-line` marking) and `facingDeg` (compass direction it faces, towards
  the traffic it controls). A sign is a point whose type is the sign type
  (`stop`, `give-way`, `priority-road`, `speed-limit`, `speed-limit-end`,
  `speed-zone`, `speed-zone-end`, `town`, `town-end`, `play-street`,
  `play-street-end`, `one-way`, `no-entry`, `no-overtaking`,
  `no-overtaking-end`, `motorway`, `motorway-end`, `exit`, `lane-end`, `roundabout`, `environmental-zone`,
  `environmental-zone-end`, `tunnel`), with `facingDeg`; `stopLine` for `stop`; `value` (the
  number shown) for speed signs; optional `text` (a town name, a road
  number, "Ausfahrt").
- A zone is a polygon whose type is `built-up`, `speed-limit`, `speed-zone`,
  `play-street`, `motorway` (the region's motorway limit: none in Germany)
  or `no-overtaking` (not a limit: where overtaking is banned), or
  `environmental-zone` (Umweltzone, not a limit; no rule reads it yet), or
  `tunnel` (low beam inside; builder `tunnel(id, road, from, to)` adds the
  zone over the road and Zeichen 327 15 m before each portal). `speed-limit` and `speed-zone` need `limit`; a `speed-limit` or
  `no-overtaking` zone may set `directionDeg` to apply one way only. Outside all
  zones the region's rural limit applies; where zones overlap the most
  specific wins (play street, signed limit, motorway, speed zone, built-up). Limits
  are in the map property `speedUnit`. Signs at zone edges are for the
  player; the rules read the zones.
- A vehicle is a point on its first lane with optional `kind` (`car`, the
  default, `bike`: a cyclist, who rides bike lanes named in its path, or
  `bus`), optional `parked` (stands all drive long, e.g. in a parking strip
  or a bus at its stop) and `hazardLights`, and `lanes` (comma-separated lane
  names in driving order; consecutive lanes meet end to start or at one
  junction), `speed` (desired, in `speedUnit`; it never exceeds the limit)
  and `startSeconds` or `triggerDistance`. Vehicles obey lights, stop signs,
  zebras and limits and never drive into anyone. A vehicle starting on a
  motorway lane appears already at its speed.
- A crossing is a two-point polyline from kerb to kerb; its Tiled object
  type is `zebra`, `signal` or `junction` (unmarked: people on the footway
  crossing a side road at its mouth; needs `junction`, the junction's
  name); optional `width` (m) is the depth of the band along the road.
- A pedestrian is a point beside a crossing's kerb end (appears there), or
  a polyline along the pavement ending at the kerb end (walks up to it),
  with properties `crossing` (the crossing's name), `triggerDistance` (m:
  appears when the car is this close) and optional `walkOut` (m walked on
  after crossing). A polyline without `crossing` is a stroller: someone
  just walking along the pavement. A junction crossing lies where the
  pavement of the road running across a side road's mouth continues over it.
- `hazards` layer (level 4, `src/core/events/hazards.ts`): a polyline of
  type `ball` (a ball rolls into the road, a child runs after it along the
  polyline and stops in the lane; `ballRoll` m) or `runner` (just the
  child), or a point of type `door` (`vehicle`: a parked car, `side`: which
  door opens), each with `triggerDistance`. Builder: `parked()`, `ball()`,
  `runner()`, `door()`; a road's `parking` option adds the strips.
- Weather (level 4): map properties `weather` (`rain` or `fog`; default
  clear) and `visibility` (m, how far the driver can see). Builder:
  `weather(kind, visibility)`. L4-R2 is in rain (100 m), L4-R3 in fog (40 m).
- `warnings` layer (level 6): a point whose type is a warning lamp
  (`oil-pressure`) with `triggerDistance`: the red lamp comes on when the car
  is that close. Builder: `warningLamp(id, road, dir, at, triggerDistance)`.
- `obstacles` layer (level 6): a point at an obstacle's centre (type
  `tree`) with `headingDeg` (its long side), `length`, `width` and
  `triggerDistance`: it comes down across the lane when the car is that
  close. Builder: `obstacle(id, road, dir, at, triggerDistance)`.
- `breakdowns` layer (level 7): a point with `triggerDistance`: the engine
  dies when the car is that close and can't be restarted. Builder:
  `breakdown(id, road, dir, at, triggerDistance)`.
- Map property `daylight` (`day` or `dusk`; builder `dusk()`): at dusk low
  beam is required (§17 Abs. 1) and the view is dimmed.
- Eco routes (level 5): map property `eco: true` (the engine starts off,
  eco rules are judged, the HUD shows the fuel meter) and optional
  `fuelTarget` (l/100 km: finishing at or under it earns `eco.economical`).
  Builder: `eco(fuelTarget)`. Targets are about 15 % above what the careful
  driver uses (`src/core/sim/fuel.ts` is a game model, not an engine map).
- The `route` layer has a point object named `start` with `headingDeg`
  (compass degrees: 0 = north, 90 = east).
- Maps are generated by scripts in `scripts/` until someone edits them in
  Tiled; after a hand edit in Tiled, stop regenerating that map.
- New maps use the road builder (`scripts/roads/builder.ts`): one file per
  map in `scripts/maps/<name>.ts` describes nodes and roads; lanes, markings,
  junctions, stop lines, signal and sign posts, zone signs, zebras, traffic
  and the route are derived, for either driving side. Lane names are
  `<road>-<fwd|rev>-<index>`. In the dev server, `?map=<name>` drives a map
  directly and `?unlockAll` opens every built route. Use `bend()` from the
  builder for curves in `via` (short pieces, no kinks). One-way roads get
  their one-way and no-entry signs where they meet junctions;
  `noOvertaking()` adds a ban stretch with its signs;
  `pedestrianCrossing()` adds a junction crossing, `pedestrian(..., { walkIn,
  walkOut })` someone who walks up to a crossing, `stroller()` someone
  walking along a pavement; a road's `bike` option
  adds a bike lane on the kerb side of each direction. Junctions include room
  for rounded kerb corners, so turning cars stay inside them. Motorways: a
  road with `motorway: true` and `median` (m) is a dual carriageway with
  lanes counted out from the median; split it into sections at plain nodes
  (seams) and give a section one more lane for an acceleration or
  deceleration lane (drawn with a broad dashed line). A ramp is a one-way
  `motorway` road whose end node is placed with `laneEnd()` (the start of an
  acceleration lane, the end of a deceleration lane). `area(..., 'motorway')`
  puts the Autobahn signs where the ramps cross its edge. `roundabout(id,
  center, radius, { node: compassDeg })` builds a roundabout: a one-way
  circle (anticlockwise in right-hand traffic) in pieces `<id>-ring-<n>`
  with a wide lane, an arm node at each angle (connect arm roads there,
  pointing at the centre), and Zeichen 205 + 215 on each arm.
- A road is one-way when all its lanes run the same way (wrong-way rule).
  A give-way or stop sign applies to the lane whose end it stands next to,
  facing its traffic (give-way rule).
- One town, many routes: each region has one town layout
  (`scripts/towns/<region>.ts`, EU-DE: Lindenau) with all roads, junctions,
  zones and fixed signs. Each route's map script calls it and adds only its
  own traffic, pedestrians, start, waypoints and finish. Use waypoints so a
  route's planned path stays where its level allows (the Westviertel's
  give-way-to-the-right junctions are for level 3 on). `?map=town` shows the
  town alone. Route tests check the signs the driver passes, not the whole map.
  Lindenau's A 71 has half interchanges at grade (no bridges): on at I1 from
  the Zubringer, off at I2 to the Rückweg; `?map=a71` drives it (not a level
  route yet). The Altstadt is an Umweltzone (signs only). ZJ, just outside town where the road from the ring, the
  Zubringer and the Rückweg meet, is a roundabout.
- Level maps are `l<level>-r<route>` (e.g. `l1-r2`). Level 1: the player
  always arrives on the road with priority. From level 2 the player gives
  way at give-way and stop signs. No give-way-to-the-right junctions, no
  oncoming traffic across the player's left turn, and no pedestrians at
  junction crossings before level 3.
- Traffic density (`src/core/world/busyTraffic.ts`): a player setting,
  Low or High, chosen on the Traffic screen right after the region (Esc on
  the level select goes back to it) and remembered; exam
  practice always runs in High (`?traffic=high` in dev). Low is the route as
  authored. High adds, deterministically from the planned path: a stream of
  oncoming cars and buses on every road (spread along long country roads),
  a car ahead and one coming up behind (single-lane roads only), two cars
  on each other arm of every junction timed to arrive with the player
  (give way, right-before-left, oncoming at turns), faster cars in the
  motorway's left lane and traffic on the other carriageway, oncoming
  cyclists, people on both pavements, and someone crossing the mouth of
  each side road the player turns into (not at lights or roundabouts).
  Extra cars appear at speed (`atSpeed`), never on top of anyone, and keep
  the lane their next turn needs (vehicles never change lanes); one coming
  up behind appears once the player has passed its start (`behindPlayer`).
  AI traffic pulls out at a give-way only if no one with priority is due
  within 7 s. Every route must also pass the careful
  driver in High (`tests/regions/euDeHighTraffic.test.ts`).
- Who gives way to whom at junctions is one function
  (`src/core/rules/priority.ts`: sign, priority side, oncoming when turning
  across); the player's rules and AI traffic both use it. AI traffic reads
  the player's indicator to guess their turn.
- Every level route has a test (`tests/regions/`) that drives it with the
  careful test driver (`tests/helpers/carefulDriver.ts`): it must finish
  with only rewards, 100 % and 3 stars.

## Rules to implement (V1, EU/German)

Rule checkers in `src/core/rules` emit `RuleHit { ruleId, position }`.
`src/core/scoring` resolves each hit against `scoring.json` into a
`RuleEvent { ruleId, severity, points, messageKey, position }`, so severity
and points never live in code. A rule only runs if `rules.json` enables it,
and every enabled rule must have a scoring entry (checked at load).
`src/core/sim/drive.ts` runs the car, camera and checkers for one step.
Severities are `reward`, `minor`, `serious` and `critical`.

Line contact: a car touches a marking when a wheel is within paint + tyre
width of it, a wheel's path crossed it during the step, or the line runs
between the wheels. One continuous contact is one hit.

Rule settings (thresholds) live in `rules.json` as `params` next to the
rule's source, read with `ruleParam()`; a missing param fails at load.

Indicators (`src/core/sim/indicator.ts`): a tap switches a side on, a second
tap switches it off, the other arrow switches over. They self-cancel after
a real turn (wheels well into the turn, then back to center), not after a
lane change. Blink at 1.5 Hz.

Lane changes (`src/core/rules/laneChange.ts`): a crossing of a dashed line
starts at first contact and counts only if the car's center ends on the
other side; touching and coming back is not a lane change. The indicator is
judged at the start of the crossing: on towards the line for at least
`minLeadSeconds` is fine, shorter is late, off or the wrong way is no
indicator (late if switched on mid-crossing). Staying on a line longer than
`maxSeconds` is straddling, once per contact.

- **Lane discipline:** crossing a solid line is a serious fault; crossing a
  dashed line without an indicator is a minor fault; straddling lanes too long
  is a minor fault; turning from the wrong lane is a serious fault
- **Indicators:** required before lane changes and turns, and when exiting
  a roundabout; a late indicator is a minor fault
- **Zebra crossings:** stop when a pedestrian is waiting or crossing; any
  wheel on the stripes while stopped is a minor fault; driving through while
  someone is crossing is a critical fault
- **Traffic lights:** stop before the stop line on red; running a red light
  is a critical fault; stopping past the line is a minor fault
- **Signs:** stop sign (full stop required), give way, priority road
- **Give way to the right** at unmarked junctions
- **Speed zones:** for example 30 zone, built-up area 50, rural roads 100
- **Following distance**
- **Roundabouts** (StVO §9a; `junctionTurns.ts`): an arm junction of a
  roundabout is a priority junction where the arms give way (sign), so
  priority and AI traffic need nothing special. Entering, the indicator must
  not be used (§9a Abs. 1); leaving is judged as a turn (indicator in good
  time, clean-turn reward); passing an arm is straight on. Navigation says
  which exit to take (counting arms you can leave by)
- **Collision with a pedestrian or vehicle:** critical fault, run ends
- **Motorway** (`src/core/rules/motorway.ts`): merging from the acceleration
  lane gives way to traffic on the motorway (§18 Abs. 3); no overtaking on
  the right outside built-up areas (§5 Abs. 1, with the §7 Abs. 2a queue and
  §7a exceptions); keep right when the right lane is free (§2 Abs. 2). No
  general limit (recommended 130 km/h, not scored)
- **Weather** (`src/core/rules/weather.ts`): under 50 m visibility at most
  50 km/h (§3 Abs. 1), a cap on the limit (`speedLimitAt`, source
  `weather`) that AI traffic keeps to as well, scored as `speed.fog-*`; low
  beam in fog or heavy rain (§17 Abs. 3), judged when pulling away (reward,
  in the route's maximum) and once if switched off while driving; also at
  dusk (§17 Abs. 1). Rain
  makes braking longer (`wetCarParams`)
- **Warning lamp** (`src/core/rules/warningLamp.ts`, level 6; theory-test
  car knowledge, game rules): when the red lamp comes on, stop at the side
  (parking strip, or the kerb side of the outermost lane, not in a junction)
  within the time, then switch the engine off; that ends the drive. Driving
  on is serious; leaving the engine running a minor fault
- **Breakdown** (`src/core/rules/breakdown.ts`, level 7, StVO §15): when
  the engine dies, hazard lights on at once (reward, or a fault after a few
  seconds), roll to the side before stopping (reward, or a fault for
  stopping in the lane), then the warning triangle out with T (reward; the
  game sets it down about 100 m back, 200 m on a motorway; forgetting it
  is serious); that ends the drive. On a motorway only the hard shoulder
  counts as the side of the road
- **Emergency stop** (`src/core/rules/emergencyStop.ts`, level 6): stop
  before an obstacle that suddenly blocks the lane (reward; hitting it is
  critical), then hazard lights on within the time (reward, or a fault);
  that ends the drive
- **Tunnels** (`src/core/rules/tunnel.ts`, Zeichen 327): low beam on
  entering (reward, in the maximum) or a fault; switched off inside, a
  fault, once per pass. Lindenau's tunnel is on the Rückweg (L6-R2, A 71)
- **Eco-driving** (`src/core/rules/eco.ts`, eco routes only): warming the
  engine up at a standstill before pulling away (§30 Abs. 1 Satz 2);
  harsh acceleration (game rule); coasting up to a red light off the
  throttle (bonus); economical drive under the route's fuel target (reward,
  in the maximum). The engine (E) switches only at a standstill

German specifics to respect: zebra crossings are never combined with traffic
lights (use a `signal` crossing there), there is no turning right on red
unless a green arrow sign is present, and give way to the right applies when
nothing else is signed.

## Scoring

Values live in `scoring.json`, never in code. Starting values:

- Rewards: +10 to +20 (correct indicator, proper stop, clean turn)
- Minor fault: −5 to −10
- Serious fault: −30
- Critical fault: the run fails immediately

At the end, the Results scene shows Pass/Fail, stars, and the fault log, with a
short explanation of each mistake.

## Levels

Each level matches one topic area of the German theory test, ordered so skills
build on each other. Each level has **3 routes** of increasing difficulty.

| Level | Topic (DE) | Player practises |
|---|---|---|
| 1 | Behaviour in traffic (Verhalten im Verkehr) | pulling away, lane keeping, indicators, lane changes, speed limits, following distance |
| 2 | Road signs (Verkehrszeichen) | stop, give way, speed signs, no entry, one-way, Zone 30, play street, no overtaking |
| 3 | Priority (Vorfahrt / Vorrang) | give way to the right, priority road, traffic lights, turning across oncoming traffic, pedestrians and cyclists when turning |
| 4 | Danger teaching (Gefahrenlehre) | scripted hazards: ball rolling into the road, door opening, bus at a stop, rain or fog, cyclist in blind spot |
| 5 | Environmental protection (Umweltschutz) | eco-driving: smooth acceleration, coasting to red lights, no idling, environmental zone signs; fuel meter in HUD |
| 6 | Technology (Technik) | warning lights while driving (pull over safely), headlights in tunnel or at dusk, emergency braking |
| 7 | Rules for operating vehicles (Vorschriften über den Betrieb der Fahrzeuge) | pre-drive check, breakdown procedure (hazard lights, warning triangle) |
| → | Exam practice | random route mixing rules from all levels |

Not planned (a top-down game can't teach them well): parking (parallel and
reverse) and the theory test's driver-fitness topic (Eignung und Befähigung:
fatigue, phone, alcohol). Don't add them back without asking.

The specific rules behind each level still follow "Do not invent traffic
rules": anything unverified gets a `TODO(rules):` instead.

Supporting systems:

- **Hazard events** (level 4): scripted, deterministic events placed on a
  route. They are lessons, not chaos; normal AI traffic still obeys the rules.
- **Decision moments** (levels 6 and 7, only for what can't be driven):
  prefer things the player does with the car (hazard lights on the Up
  arrow, pulling over, stopping the engine). Otherwise the sim pauses and the player picks
  one of 2 or 3 options (for example "Your phone rings: answer / ignore /
  pull over"). Each option maps to a `RuleEvent`. Options and outcomes come
  from region config.

## Progression

All numbers live in `progression.json`, never in code. A route's **maximum
score** is the sum of the reward points available on it (turns, junctions,
signs, hazards, decisions), known in advance from the route definition.
Rewards that depend on timing (stopping at a red light) are a bonus outside
the maximum; the percentage is capped at 100 %.

**A route run passes if:**

1. there is no critical fault (which ends the run immediately),
2. there is at most 1 serious fault, and
3. the score is at least **70 %** of the maximum.

**Stars:** 1 star at 70 %, 2 at 85 %, 3 at 95 %. Replays keep the best result.

**Unlocking:** passing a route unlocks the next route; passing all 3 routes
unlocks the next level; passing all 7 levels unlocks exam practice.

**Exam practice** is stricter: no critical fault, **no** serious fault, and at
least **80 %**.

Progress (passed routes, best score, stars) is saved in `localStorage`.

## Milestones (build in order, one per session)

V1: core systems and levels 1 to 3.

1. Project scaffold, car movement, camera
2. Road with lanes and line-crossing detection
3. Indicators and lane-change rules
4. Navigation prompts, turns and lane selection
5. Zebra crossing and pedestrians
6. Traffic lights and signs
7. Scoring, fault log, Results screen (pass rules and stars)
8. Progression: level and route select, unlocking, saving to `localStorage`
8a. Speed limits: `zones` layer, speed-limit / zone / town signs, speeding
    rule (needed by levels 1 and 2). The HUD never shows the limit: the
    player reads it from the road signs and remembers it, as in a real test
8b. Minimal AI traffic: scripted, rule-abiding vehicles that follow lanes,
    keep to limits and stop at lines and lights (needed for following
    distance, give way, no overtaking and level 3)
8c. Reusable road-builder script: roads described by centreline; lanes,
    markings, junctions, stop lines and sign posts derived (works for
    either driving side); used to build the level maps
9. Level 1 routes (Behaviour in traffic)
10. Level 2 routes (Road signs), with one-way streets and no entry
    (wrong-way rule), give way and no overtaking (using 8b traffic)
11. Level 3 routes (Priority)
12. Region select screen (EU only active; Bangladesh shown as "coming soon")

After V1:

- Hazard event system and level 4
- Eco meter and level 5
- Levels 6 and 7 (with decision moments where needed)
- Exam practice
- Roundabouts, multi-lane roads and highway routes, added to the levels where
  they fit
- Cockpit view (3D, likely Three.js; ask before adding it): a second
  renderer the player can switch to, built from the same core world model.
  Adds mirror and shoulder checks (Schulterblick) as scored rules.

## Working conventions

- Keep changes small and scoped to the current milestone.
- Write Vitest tests for every rule checker in `src/core/rules`.
- Ask before adding a new dependency.
- All player-facing text goes through `i18n` keys (Bangla comes in V2).
- AI traffic and pedestrians always obey the rules; there is no chaotic traffic.
- Visual reference: a top-down city junction with HUD panels for navigation
  (top left), score and region badge (top right), speed and indicators
  (bottom left), and the fault log (bottom right).
  - Score panel: score against the route's maximum with a progress bar
    marked at the pass threshold, plus "Level N · Topic · Route x/3".
  - Fault log: critical count and serious count against the limit
    (for example "Serious 0/1"), plus a pass status line.
  - Controls: W accelerate, A/D steer, Space (or S) brake, Left/Right
    arrow for the left/right indicator, Up arrow for the hazard lights
    (both sides flash; they don't count as an indicator), T to put out the
    warning triangle (after a breakdown, when stopped), L low beam, E engine on/off (only
    when stopped), H handbrake, R to switch between
    drive and reverse (only when stopped; automatic gearbox, so braking
    never turns into reversing), V to switch camera view, Esc to pause.
    Show a controls hint on the first route. Holding W presses the pedal
    down gradually (light at first, full after about 1.6 s), so keyboard
    players can accelerate gently.
  - One-off key presses use key 'down' events, not Phaser's `JustDown`,
    which loses a tap released within the same frame.
  - 16:9 canvas scaled to fit the window; desktop first, touch later.
