import { MapBuilder, bend } from '../roads/builder.ts';

/** The roundabout where the Zubringer, the road from the ring and the Rückweg meet: centre and radius (middle of its lane), m. */
const ZJ_CENTER: [number, number] = [900, 960];
const ZJ_RADIUS = 18;
/** Radius of the on-ramp's bend, m. */
const RAMP_BEND_RADIUS = 50;

/**
 * Lindenau: the one town every EU-DE route is driven in ("one town, many
 * routes"). This file is the shared road layout: roads, junctions, zones and
 * fixed signs. Each route (scripts/maps/l*-r*.ts) adds only its own traffic,
 * pedestrians, start, waypoints and finish.
 *
 * North is up; units are meters.
 *
 *                             Ringstraße (priority road)
 *        +----NW1------NW2------BN-------KN--------SN------+
 *        |    |  WEST-  |       |   ALT- ^ Kirch-   | Schloss-
 *       WV1--G1---------G2   Bahnhof-  STADT  gasse  v  gasse
 *        |    | VIERTEL |       |  M0<---M1<--Markt--N1
 *       WV2--G3---------G4      |                    |Lindenweg
 *        |  (Zone 30, right-    |                    |
 *  L1100 |   before-left)       |                    |
 *  W ---RW======= Hauptstraße ==X(lights)===========H3=====RE---- B 27 (east, 100, 70 bends,
 *        |                      |                          |       no overtaking)
 *        |                      SC--Schulstraße (Zone 30)  |
 *        |                      |       \ play street      |
 *        +----------------------BS-------AS----------------+
 *                               |       |
 *                               |      (ZJ)-------- Zubringer --------I1
 *                       L 1100  |       |                              \ on-ramp
 *                     (south,   |       | Rückweg     A 71 <====MA=====MB===== (from the east)
 *                     100, 70,  |       |           //  (acceleration lane MA-MB)
 *                     no over-  |       |          //
 *                     taking)   |       |         ||  MC
 *                               |       I2 <-exit-||  MD (deceleration lane MC-MD)
 *                               |                 ||
 *                                                 A 71 (to the south)
 *
 * The A 71 (no general limit; recommended 130) is a dual carriageway with a
 * median. Only its town-side carriageway (from the east, bending south) has
 * ramps: a half interchange (Halbanschlussstelle) to get on at I1 and one to
 * get off at I2, so a route can go out on the Zubringer, along the
 * motorway, and back on the Rückweg. No bridges: everything is at grade.
 *
 * Bike lanes: a Radfahrstreifen along the Hauptstraße, Schutzstreifen on the
 * north ring between NW2 and KN.
 *
 * Tunnel: on the Rückweg, about 180 m long (rural, no other route uses it before level 6).
 *
 * Umweltzone (environmental zone): the Altstadt, between the north ring and
 * the Hauptstraße.
 *
 * Roundabout: ZJ, just outside town (Zeichen 215 under 205 on each arm).
 *
 * Priority: the Ringstraße and the Hauptstraße / B 27 are priority roads
 * (Zeichen 306); where the ring meets the Hauptstraße (RW, RE) the ring gives
 * way, and its priority ends there (Zeichen 307). The Westviertel is the only
 * area with give-way-to-the-right junctions: routes before level 3 never
 * plan a path through it. The Altstadt has one-way streets.
 */

export const TOWN_SIZE_M = 2400;

/**
 * The Westviertel's give-way-to-the-right junctions. Routes before level 3
 * avoid them, so a wrong turn is never recalculated through them.
 */
export const WESTVIERTEL_JUNCTIONS = ['G1', 'G2', 'G3', 'G4'] as const;

export function lindenau(): MapBuilder {
  // Lanes 4 m wide: a little more than typical town lanes (3 to 3.5 m), to leave room for keyboard steering.
  const b = new MapBuilder({ drivingSide: 'right', sizeM: TOWN_SIZE_M, laneWidth: 4 });

  // --- Nodes ---
  const nodes: Record<string, [number, number]> = {
    // Ring junctions, clockwise from the west.
    RW: [200, 520],
    WV2: [200, 410],
    WV1: [200, 300],
    NW1: [330, 200],
    NW2: [460, 200],
    BN: [600, 200],
    KN: [760, 200],
    SN: [940, 200],
    RE: [1100, 520],
    AS: [900, 850],
    BS: [600, 850],
    // Inside the ring.
    X: [600, 520],
    H3: [940, 520],
    M0: [600, 380],
    M1: [760, 380],
    N1: [940, 380],
    SC: [600, 680],
    G1: [330, 300],
    G2: [460, 300],
    G3: [330, 410],
    G4: [460, 410],
    G4S: [460, 485],
    // Zubringer to the A 71 and the Rückweg from it.
    I1: [1750, 960],
    I2: [760, 2040],
    // A 71: from the east edge, bending south (centreline on the median).
    AE: [2390, 1100],
    MA: [1600, 1100],
    MB: [1350, 1100],
    MC: [900, 1650],
    MD: [900, 1900],
    AS0: [900, 2390],
    // Country roads out of town.
    W0: [10, 520],
    B27E: [2390, 450],
    S0: [650, 2390],
  };
  for (const [id, [x, y]] of Object.entries(nodes)) b.node(id, x, y);

  // --- Ringstraße (clockwise is fwd), with rounded corners ---
  b.road('ring-w2', { from: 'RW', to: 'WV2' })
    .road('ring-w1', { from: 'WV2', to: 'WV1' })
    .road('ring-nw', { from: 'WV1', to: 'NW1', via: [[200, 260], ...bend([200, 260], [200, 200], [260, 200], 12)] })
    .road('ring-n1', { from: 'NW1', to: 'NW2' })
    // Schutzstreifen (dashed bike lanes) on the north ring between the Westviertel and the Altstadt.
    .road('ring-n2', { from: 'NW2', to: 'BN', bike: 'protective-strip' })
    .road('ring-n3', { from: 'BN', to: 'KN', bike: 'protective-strip' })
    .road('ring-n4', { from: 'KN', to: 'SN' })
    .road('ring-ne', { from: 'SN', to: 'RE', via: [[1040, 200], ...bend([1040, 200], [1100, 200], [1100, 260], 12)] })
    .road('ring-se', { from: 'RE', to: 'AS', via: [[1100, 790], ...bend([1100, 790], [1100, 850], [1040, 850], 12)] })
    .road('ring-s1', { from: 'AS', to: 'BS' })
    .road('ring-sw', { from: 'BS', to: 'RW', via: [[260, 850], ...bend([260, 850], [200, 850], [200, 790], 12)] });

  // --- Hauptstraße (two lanes each way) and the B 27 ---
  // A Radfahrstreifen (bike lane with a solid line) on both sides.
  const avenue = { lanes: { fwd: 2, rev: 2 }, center: 'solid', bike: 'cycle-lane' } as const;
  b.road('haupt-w', { from: 'RW', to: 'X', ...avenue })
    .road('haupt-m', { from: 'X', to: 'H3', ...avenue })
    .road('haupt-e', { from: 'H3', to: 'RE', ...avenue })
    .road('b27', {
      from: 'RE',
      to: 'B27E',
      via: [
        [1250, 520],
        ...bend([1250, 520], [1450, 520], [1550, 450], 10),
        ...bend([1550, 450], [1650, 380], [1800, 380], 10),
        [2000, 380],
        ...bend([2000, 380], [2100, 380], [2150, 415], 8),
        ...bend([2150, 415], [2200, 450], [2300, 450], 8),
      ],
    });

  // --- L 1100: west into town, and from the south ---
  b.road('l1100-w', { from: 'W0', to: 'RW' }).road('l1100-s', {
    from: 'S0',
    to: 'BS',
    via: [
      [650, 2200],
      ...bend([650, 2200], [650, 1900], [560, 1750], 10),
      ...bend([560, 1750], [470, 1600], [470, 1450], 10),
      [470, 1250],
      ...bend([470, 1250], [470, 1100], [535, 1035], 8),
      ...bend([535, 1035], [600, 970], [600, 900], 8),
    ],
  });

  // --- Bahnhofstraße (north-south through the middle) ---
  b.road('bahnhof-n', { from: 'BN', to: 'M0' })
    .road('bahnhof-m', { from: 'M0', to: 'X' })
    // South of the lights: parking along both kerbs (and the school bus stop).
    .road('bahnhof-s1', { from: 'X', to: 'SC', parking: true })
    .road('bahnhof-s2', { from: 'SC', to: 'BS', parking: true });

  // --- Altstadt: one-way loop and the Lindenweg ---
  const oneWay = { lanes: { fwd: 1, rev: 0 } };
  b.road('kirchgasse', { from: 'M1', to: 'KN', ...oneWay })
    .road('schlossgasse', { from: 'SN', to: 'N1', ...oneWay })
    .road('markt-e', { from: 'N1', to: 'M1', ...oneWay })
    .road('markt-w', { from: 'M1', to: 'M0', ...oneWay })
    .road('lindenweg', { from: 'H3', to: 'N1', parking: true });

  // --- Schulviertel: the Schulstraße (Zone 30) bends into a play street down to the ring ---
  b.road('schulstr', { from: 'SC', to: 'AS', parking: true, via: [[820, 680], ...bend([820, 680], [900, 680], [900, 760], 10)] });

  // --- A 71 (motorway): two lanes each way, a median, an acceleration lane (MA-MB) and a deceleration lane (MC-MD) ---
  // With a hard shoulder (Seitenstreifen) on both carriageways, where a broken-down car stops.
  const motorway = { motorway: true, median: 4, center: 'solid', shoulder: true } as const;
  b.road('a71-1', { from: 'AE', to: 'MA', lanes: { fwd: 2, rev: 2 }, ...motorway })
    .road('a71-2', { from: 'MA', to: 'MB', lanes: { fwd: 3, rev: 2 }, ...motorway })
    .road('a71-3', { from: 'MB', to: 'MC', lanes: { fwd: 2, rev: 2 }, via: [[1300, 1100], ...bend([1300, 1100], [900, 1100], [900, 1500], 24)], ...motorway })
    .road('a71-4', { from: 'MC', to: 'MD', lanes: { fwd: 3, rev: 2 }, ...motorway })
    .road('a71-5', { from: 'MD', to: 'AS0', lanes: { fwd: 2, rev: 2 }, ...motorway });

  // --- Zubringer from the ring (AS) to the on-ramp at I1; the Rückweg from the exit (I2) back to it ---
  // ZJ: a roundabout with three arms (north from the ring, east the Zubringer, west the Rückweg).
  b.roundabout('ZJ', ZJ_CENTER, ZJ_RADIUS, { ZJN: 0, ZJE: 90, ZJW: 270 });
  b.road('zubringer-n', { from: 'AS', to: 'ZJN' }).road('zubringer', { from: 'ZJE', to: 'I1' });
  const zubringerLength = b.roadLength('zubringer');
  const ramp = { lanes: { fwd: 1, rev: 0 }, motorway: true } as const;
  // On-ramp: south from I1, a tight bend to the west, then straight onto the start of the acceleration lane.
  const [jx, jy] = b.laneEnd('a71-2', 'fwd', 3, 'start');
  // Where the bend ends, m along the ramp from I1 (y 960): the straight down, then a quarter circle.
  const rampBendEnd = Math.ceil(jy - RAMP_BEND_RADIUS - 960 + (RAMP_BEND_RADIUS * Math.PI) / 2);
  b.node('RJ1', jx, jy).road('a71-auf', { from: 'I1', to: 'RJ1', via: bend([1750, jy - RAMP_BEND_RADIUS], [1750, jy], [1750 - RAMP_BEND_RADIUS, jy], 10), ...ramp });
  // Exit ramp: on from the end of the deceleration lane, round to the west to I2.
  const [ex, ey] = b.laneEnd('a71-4', 'fwd', 3, 'end');
  b.node('RJ2', ex, ey).road('a71-ab', { from: 'RJ2', to: 'I2', via: [[ex, ey + 20], ...bend([ex, ey + 20], [ex, 2040], [ex - (2040 - ey - 20), 2040], 12)], ...ramp });
  // Zeichen 531 before the acceleration lane ends (it ends with a71-2): 300 m ahead, on the ramp.
  // TODO(rules): check which sign (if any) German motorways post before an acceleration lane ends.
  const laneEndWarning = 300;
  b.sign('a71-auf', 'fwd', b.roadLength('a71-auf') - (laneEndWarning - b.roadLength('a71-2')), 'lane-end', { text: `${laneEndWarning} m` });
  b.road('rueckweg', {
    from: 'I2',
    to: 'ZJW',
    via: [[760, 1900], ...bend([760, 1900], [760, 1700], [700, 1550], 10), [660, 1450], ...bend([660, 1450], [620, 1350], [620, 1200], 10), ...bend([620, 1200], [620, 960], [800, 960], 12)],
  });

  // A tunnel on the Rückweg, through the hill north of the exit (Zeichen 327: low beam inside).
  b.tunnel('rueckweg-tunnel', 'rueckweg', 610, 790);

  // --- Westviertel grid (Zone 30, give way to the right) ---
  b.road('wv-w1', { from: 'WV1', to: 'G1' })
    .road('wv-12', { from: 'G1', to: 'G2' })
    .road('wv-w2', { from: 'WV2', to: 'G3' })
    .road('wv-34', { from: 'G3', to: 'G4' })
    .road('wv-n1', { from: 'NW1', to: 'G1' })
    .road('wv-13', { from: 'G1', to: 'G3' })
    .road('wv-n2', { from: 'NW2', to: 'G2' })
    .road('wv-24', { from: 'G2', to: 'G4' })
    .road('wv-stub', { from: 'G4', to: 'G4S' });

  // --- Junctions ---
  const ringPriority = { prioritySign: 'priority-road' } as const;
  b.junction('RW', { type: 'give-way', roads: ['ring-w2', 'ring-sw'], ...ringPriority })
    .junction('RE', { type: 'give-way', roads: ['ring-ne', 'ring-se'], ...ringPriority })
    .junction('H3', { type: 'give-way', roads: ['lindenweg'], ...ringPriority })
    .junction('X', { type: 'signals', greenSeconds: 14, groups: { 'haupt-w': 'A', 'haupt-m': 'A', 'bahnhof-m': 'B', 'bahnhof-s1': 'B' } })
    .junction('WV2', { type: 'give-way', roads: ['wv-w2'], ...ringPriority })
    .junction('WV1', { type: 'give-way', roads: ['wv-w1'], ...ringPriority })
    .junction('NW1', { type: 'give-way', roads: ['wv-n1'], ...ringPriority })
    .junction('NW2', { type: 'give-way', roads: ['wv-n2'], ...ringPriority })
    .junction('BN', { type: 'give-way', roads: ['bahnhof-n'], ...ringPriority })
    .junction('KN', { type: 'give-way', roads: ['kirchgasse'], ...ringPriority })
    .junction('SN', { type: 'give-way', roads: [], ...ringPriority })
    .junction('AS', { type: 'stop', roads: ['schulstr'], ...ringPriority })
    .junction('BS', { type: 'stop', roads: ['l1100-s', 'bahnhof-s2'], ...ringPriority })
    .junction('M0', { type: 'give-way', roads: ['markt-w'] })
    .junction('SC', { type: 'give-way', roads: ['schulstr'] })
    .junction('N1', { type: 'give-way', roads: ['schlossgasse'] })
    // Only one way in: nobody to give way to.
    .junction('M1', { type: 'give-way', roads: [], prioritySign: 'none' })
    // The ramps' ends have nobody to give way to.
    .junction('I1', { type: 'give-way', roads: [], prioritySign: 'none' })
    .junction('I2', { type: 'give-way', roads: [], prioritySign: 'none' });
  // G1..G4 have no signs: give way to the right.

  // End of the ring's priority before it meets the Hauptstraße (Zeichen 307).
  b.sign('ring-w2', 'rev', 60, 'priority-road-end')
    .sign('ring-sw', 'fwd', 600, 'priority-road-end')
    .sign('ring-ne', 'fwd', 380, 'priority-road-end')
    .sign('ring-se', 'rev', 60, 'priority-road-end');

  // Exit sign (Zeichen 333) where the exit ramp leaves the motorway.
  b.sign('a71-ab', 'fwd', 4, 'exit', { text: 'Ausfahrt' });

  // Route number of the Bundesstraße (Zeichen 401), both ways.
  b.sign('b27', 'fwd', 120, 'route-number', { text: 'B 27' }).sign('b27', 'rev', 1250, 'route-number', { text: 'B 27' });

  // --- People walking along the pavements (they appear when the player is near) ---
  b.stroller('walk-haupt-1', 'haupt-w', 'right', 60, 300, 160)
    .stroller('walk-haupt-2', 'haupt-m', 'left', 300, 40, 160)
    .stroller('walk-bahnhof-1', 'bahnhof-n', 'left', 20, 160, 140)
    .stroller('walk-bahnhof-2', 'bahnhof-s1', 'right', 140, 20, 140)
    .stroller('walk-ring-1', 'ring-n3', 'right', 20, 140, 140)
    .stroller('walk-ring-2', 'ring-n2', 'left', 120, 20, 140)
    .stroller('walk-markt', 'markt-w', 'left', 10, 140, 120)
    .stroller('walk-linden', 'lindenweg', 'right', 20, 120, 120)
    .stroller('walk-schule', 'schulstr', 'left', 20, 200, 140)
    .stroller('walk-ring-s', 'ring-s1', 'right', 40, 260, 150);

  // --- Areas and limits ---
  b.area('town', 'built-up', [[150, 150], [1150, 150], [1150, 905], [150, 905]], { townName: 'Lindenau' })
    .area('westviertel-30', 'speed-zone', [[228, 228], [585, 228], [585, 505], [228, 505]], { limit: 30 })
    .area('schulviertel-30', 'speed-zone', [[615, 665], [1000, 665], [1000, 838], [615, 838]], { limit: 30 })
    .area('am-anger', 'play-street', [[880, 775], [925, 775], [925, 830], [880, 830]])
    // The Altstadt is an environmental zone (Umweltzone, Zeichen 270.1 / 270.2). Signs only: the player's car has its sticker.
    .area('umweltzone', 'environmental-zone', [[575, 240], [985, 240], [985, 470], [575, 470]])
    // B 27: 70 through the bends, no overtaking on the first stretch out of town.
    .limit('b27-70', 'b27', 'both', 300, 900, 70)
    .noOvertaking('b27-no-overtaking', 'b27', 'both', 80, 500)
    // L 1100 south: no overtaking and 70 on the winding part.
    .noOvertaking('l1100-no-overtaking', 'l1100-s', 'both', 200, 900)
    .limit('l1100-70', 'l1100-s', 'both', 900, 1400, 70)
    // The motorway (Zeichen 330.1 where the on-ramp enters it, 330.2 where the exit ramp leaves it).
    .area('a71', 'motorway', [[830, 1000], [2500, 1000], [2500, 2500], [830, 2500]])
    // Onto the on-ramp's tight bend: a speed funnel down the Zubringer (70, 50, 30), the 30 on round
    // the corner at I1 (repeated at the ramp mouth) and down the ramp to the end of the bend, then 60
    // to the acceleration lane. The exit ramp: 60.
    // TODO(rules): game settings for the ramp geometry, not StVO defaults.
    .limit('zubringer-70', 'zubringer', 'fwd', zubringerLength - 500, zubringerLength - 300, 70, 50)
    .limit('zubringer-50', 'zubringer', 'fwd', zubringerLength - 300, zubringerLength - 150, 50, 30)
    .limit('zubringer-30', 'zubringer', 'fwd', zubringerLength - 150, zubringerLength, 30, { endValue: null })
    .limit('a71-auf-30', 'a71-auf', 'fwd', 0, rampBendEnd, 30, { endValue: 60, signAt: 20 })
    .limit('a71-auf-60', 'a71-auf', 'fwd', rampBendEnd, 400, 60)
    .limit('a71-ab-60', 'a71-ab', 'fwd', 10, 200, 60);

  return b;
}
