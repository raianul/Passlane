import { MapBuilder } from '../roads/builder.ts';

/**
 * Level 3, route 1 (Priority, easy): give way to the right in a Zone 30
 * with no priority signs. At J1 (straight on) a car comes from the right:
 * let it go first. At J2 (turn right) a car comes from the left: it waits
 * for you. At J3 turn left.
 *
 *                            N3
 *                            |
 *   W2 -------- J2 --------- J3 ---- E3
 *               |            |
 *   W1 -------- J1 ------- E1 (S3)
 *               |
 *               A
 */
export default function build(): Record<string, unknown> {
  return (
    new MapBuilder({ drivingSide: 'right', sizeM: 360 })
      .node('A', 180, 350)
      .node('J1', 180, 260)
      .node('J2', 180, 140)
      .node('J3', 300, 140)
      .node('W1', 30, 260)
      .node('E1', 330, 260)
      .node('W2', 30, 140)
      .node('N3', 300, 15)
      .node('S3', 300, 225)
      .node('E3', 350, 140)
      .road('a', { from: 'A', to: 'J1' })
      .road('b', { from: 'J1', to: 'J2' })
      .road('c1w', { from: 'J1', to: 'W1' })
      .road('c1e', { from: 'J1', to: 'E1' })
      .road('c2w', { from: 'J2', to: 'W2' })
      .road('c2e', { from: 'J2', to: 'J3' })
      .road('d-n', { from: 'J3', to: 'N3' })
      .road('d-s', { from: 'J3', to: 'S3' })
      .road('c3e', { from: 'J3', to: 'E3' })
      .area('town', 'built-up', [[-10, -10], [370, -10], [370, 370], [-10, 370]])
      .area('zone30', 'speed-zone', [[-10, -10], [370, -10], [370, 330], [-10, 330]], { limit: 30 })
      // From the right at J1 (westbound on c1), arriving about when the player does.
      .vehicle('from-right', { path: [['c1e', 'rev', 1], ['c1w', 'fwd', 1]], at: 55, speed: 30 })
      // From the left at J2 (eastbound on c2): it must wait for the player.
      .vehicle('from-left', { path: [['c2w', 'rev', 1], ['c2e', 'fwd', 1], ['c3e', 'fwd', 1]], at: 30, speed: 30, triggerDistance: 175 })
      .start('a', 'fwd', 1, 10)
      .waypoint('c2e', 'fwd', 1, 40)
      .finish('d-n', 'fwd', 1, 80)
      .build()
  );
}
