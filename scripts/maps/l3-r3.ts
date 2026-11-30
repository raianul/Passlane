import { MapBuilder } from '../roads/builder.ts';

/**
 * Level 3, route 3 (Priority, hard): traffic lights on a two-lane avenue.
 * Change to the left lane, turn left at the lights when green, after the
 * oncoming cars. Then at an unsigned junction give way to the right while
 * turning right, where a pedestrian is crossing.
 *
 *   TW -------- J2 --------- TE
 *               |
 *             north
 *               |
 *   AW ====avenue==== X ====avenue==== AE      (X: traffic lights)
 *                     |
 *                   south
 */
export default function build(): Record<string, unknown> {
  return (
    new MapBuilder({ drivingSide: 'right', sizeM: 500 })
      .node('AW', 10, 330)
      .node('X', 260, 330)
      .node('AE', 490, 330)
      .node('S', 260, 490)
      .node('J2', 260, 140)
      .node('TW', 10, 140)
      .node('TE', 490, 140)
      .road('avenue-w', { from: 'AW', to: 'X', lanes: { fwd: 2, rev: 2 }, center: 'solid' })
      .road('avenue-e', { from: 'X', to: 'AE', lanes: { fwd: 2, rev: 2 }, center: 'solid' })
      .road('north', { from: 'X', to: 'J2' })
      .road('south', { from: 'X', to: 'S' })
      .road('top-w', { from: 'J2', to: 'TW' })
      .road('top-e', { from: 'J2', to: 'TE' })
      .junction('X', { type: 'signals', greenSeconds: 14, groups: { 'avenue-w': 'A', 'avenue-e': 'A', north: 'B', south: 'B' } })
      .area('town', 'built-up', [[-10, -10], [510, -10], [510, 510], [-10, 510]])
      .pedestrianCrossing('x-top', 'top-e', 'J2')
      .pedestrian('ped-top', 'x-top', 'left', 50)
      // A slower car ahead in the right lane, going straight on at the lights.
      .vehicle('lead', { path: [['avenue-w', 'fwd', 2], ['avenue-e', 'fwd', 2]], at: 60, speed: 35 })
      // Oncoming on the avenue: they go straight on through the lights while the player waits to turn left.
      .vehicle('oncoming-1', { path: [['avenue-e', 'rev', 1], ['avenue-w', 'rev', 1]], at: 30, speed: 45, startSeconds: 6 })
      .vehicle('oncoming-2', { path: [['avenue-e', 'rev', 2], ['avenue-w', 'rev', 2]], at: 20, speed: 40, startSeconds: 9 })
      // From the right at J2 (westbound on top-e): it has priority over the player turning right.
      .vehicle('from-right', { path: [['top-e', 'rev', 1], ['top-w', 'fwd', 1]], at: 140, speed: 40, triggerDistance: 220 })
      .start('avenue-w', 'fwd', 2, 10)
      .finish('top-e', 'fwd', 1, 120)
      .build()
  );
}
