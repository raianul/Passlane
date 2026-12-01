import { MapBuilder, bend } from '../roads/builder.ts';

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
 *                               |
 *                               L 1100 (south, 100, 70, no overtaking)
 *
 * Bike lanes: a Radfahrstreifen along the Hauptstraße, Schutzstreifen on the
 * north ring between NW2 and KN.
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
    .junction('M1', { type: 'give-way', roads: [], prioritySign: 'none' });
  // G1..G4 have no signs: give way to the right.

  // End of the ring's priority before it meets the Hauptstraße (Zeichen 307).
  b.sign('ring-w2', 'rev', 60, 'priority-road-end')
    .sign('ring-sw', 'fwd', 600, 'priority-road-end')
    .sign('ring-ne', 'fwd', 380, 'priority-road-end')
    .sign('ring-se', 'rev', 60, 'priority-road-end');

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
    // B 27: 70 through the bends, no overtaking on the first stretch out of town.
    .limit('b27-70', 'b27', 'both', 300, 900, 70)
    .noOvertaking('b27-no-overtaking', 'b27', 'both', 80, 500)
    // L 1100 south: no overtaking and 70 on the winding part.
    .noOvertaking('l1100-no-overtaking', 'l1100-s', 'both', 200, 900)
    .limit('l1100-70', 'l1100-s', 'both', 900, 1400, 70);

  return b;
}
