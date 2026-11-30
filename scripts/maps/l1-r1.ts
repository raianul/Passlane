import { MapBuilder, bend } from '../roads/builder.ts';

/**
 * Level 1, route 1 (Behaviour in traffic, easy): pull away, pass the town
 * sign (50 from there), keep the lane through a gentle S-bend, and make two
 * right turns with the indicator. No traffic in your direction; one car comes
 * the other way.
 *
 *            N
 *            |
 *   A ------ J1 ---~~~--- J2 ------ E
 *                         |
 *          W2 ----------- J3
 *                         |
 *                         S
 *
 * The player always arrives on the road with priority: each side road has a
 * give-way sign (no give-way-to-the-right junctions before level 3).
 */
export default function build(): Record<string, unknown> {
  return (
    new MapBuilder({ drivingSide: 'right', sizeM: 400 })
      .node('A', 10, 110)
      .node('J1', 150, 110)
      .node('J2', 310, 140)
      .node('E', 395, 140)
      .node('N', 150, 15)
      .node('J3', 310, 270)
      .node('S', 310, 390)
      .node('W2', 120, 270)
      .road('main-a', { from: 'A', to: 'J1' })
      // A gentle S-bend between the two junctions: lane keeping.
      .road('main-b', { from: 'J1', to: 'J2', via: [[180, 110], ...bend([180, 110], [215, 110], [230, 125]), ...bend([230, 125], [245, 140], [280, 140])] })
      .road('main-c', { from: 'J2', to: 'E' })
      .road('park', { from: 'J1', to: 'N' })
      .road('birch', { from: 'J2', to: 'J3' })
      .road('birch-s', { from: 'J3', to: 'S' })
      .road('elm', { from: 'J3', to: 'W2' })
      .junction('J1', { type: 'give-way', roads: ['park'] })
      .junction('J2', { type: 'give-way', roads: ['birch'] })
      .junction('J3', { type: 'give-way', roads: ['elm'] })
      // The town starts 30 m in: the player pulls away outside it and passes the town sign.
      .area('town', 'built-up', [[30, -10], [410, -10], [410, 410], [30, 410]], { townName: 'Lindenau' })
      .vehicle('oncoming', { path: [['main-c', 'rev', 1], ['main-b', 'rev', 1], ['main-a', 'rev', 1]], at: 5, speed: 45, startSeconds: 6 })
      .start('main-a', 'fwd', 1, 12)
      .finish('elm', 'fwd', 1, 110)
      .build()
  );
}
