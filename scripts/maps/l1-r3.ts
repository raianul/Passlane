import { MapBuilder, bend } from '../roads/builder.ts';

/**
 * Level 1, route 3 (Behaviour in traffic, hard): a winding country road
 * (100, then a signed 70 stretch, then 100 again) behind a car, into town
 * (50 from the town sign). In town: turn right, change to the left lane on a
 * two-lane street and turn left, then turn left again.
 *
 *          CN       S2
 *          |    C2--J3
 *          |        |
 *          K ====== J2 ---- SE
 *         /
 *   CW --~
 *
 * The player always arrives on the road with priority (side roads give way).
 * No oncoming traffic crosses the left turns: turning across traffic is level 3.
 */
export default function build(): Record<string, unknown> {
  return (
    new MapBuilder({ drivingSide: 'right', sizeM: 580 })
      .node('CW', 10, 520)
      .node('K', 260, 300)
      .node('CN', 260, 15)
      .node('J2', 450, 300)
      .node('SE', 570, 300)
      .node('J3', 450, 140)
      .node('S2', 450, 15)
      .node('C2', 300, 140)
      .road('country', { from: 'CW', to: 'K', via: [[120, 520], ...bend([120, 520], [200, 520], [230, 460], 10), ...bend([230, 460], [260, 400], [260, 360], 10)] })
      .road('country-n', { from: 'K', to: 'CN' })
      .road('station', { from: 'K', to: 'J2', lanes: { fwd: 2, rev: 2 }, center: 'solid' })
      .road('station-e', { from: 'J2', to: 'SE', lanes: { fwd: 2, rev: 2 }, center: 'solid' })
      .road('school', { from: 'J2', to: 'J3' })
      .road('school-n', { from: 'J3', to: 'S2' })
      .road('church', { from: 'J3', to: 'C2' })
      .junction('K', { type: 'give-way', roads: ['station'] })
      .junction('J2', { type: 'give-way', roads: ['school'] })
      .junction('J3', { type: 'give-way', roads: ['church'] })
      // Signed 70 on the bends, then the rural 100 again until the town sign.
      .limit('bends-70', 'country', 'both', 90, 200, 70)
      .area('town', 'built-up', [[150, -10], [600, -10], [600, 400], [150, 400]], { townName: 'Birkenfeld' })
      // A car ahead on the country road, going straight on at K: keep a safe distance.
      .vehicle('lead', { path: [['country', 'fwd', 1], ['country-n', 'fwd', 1]], at: 60, speed: 80, startSeconds: 1 })
      // Oncoming traffic on the country road (no conflict: the player turns right at K).
      .vehicle('oncoming', { path: [['country-n', 'rev', 1], ['country', 'rev', 1]], at: 150, speed: 50, startSeconds: 2 })
      // A slow car in the right lane of the two-lane street, going straight on.
      .vehicle('slow', { path: [['station', 'fwd', 2], ['station-e', 'fwd', 2]], at: 40, speed: 30, triggerDistance: 120 })
      .start('country', 'fwd', 1, 12)
      .finish('church', 'fwd', 1, 100)
      .build()
  );
}
