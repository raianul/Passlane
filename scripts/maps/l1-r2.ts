import { MapBuilder } from '../roads/builder.ts';

/**
 * Level 1, route 2 (Behaviour in traffic, medium): a town avenue with two
 * lanes each way. Start in the right lane behind a slower car (keep your
 * distance), change to the left lane with the indicator before the solid
 * section, turn left, then turn right. The town sign is just after the start.
 *
 *                 N
 *                 |
 *                 J2 ------ BE
 *                 |
 *   W ===avenue== J1 ==avenue== E
 *                 |
 *                 S
 *
 * The player always arrives on the road with priority (side roads give way).
 * No oncoming traffic crosses the left turn: turning across traffic is level 3.
 */
export default function build(): Record<string, unknown> {
  return (
    new MapBuilder({ drivingSide: 'right', sizeM: 460 })
      .node('W', 10, 330)
      .node('J1', 250, 330)
      .node('E', 450, 330)
      .node('S', 250, 450)
      .node('J2', 250, 150)
      .node('N', 250, 15)
      .node('BE', 450, 150)
      .road('avenue-w', { from: 'W', to: 'J1', lanes: { fwd: 2, rev: 2 }, center: 'solid' })
      .road('avenue-e', { from: 'J1', to: 'E', lanes: { fwd: 2, rev: 2 }, center: 'solid' })
      .road('mill', { from: 'J1', to: 'J2' })
      .road('mill-s', { from: 'J1', to: 'S' })
      .road('mill-n', { from: 'J2', to: 'N' })
      .road('brook', { from: 'J2', to: 'BE' })
      .junction('J1', { type: 'give-way', roads: ['mill', 'mill-s'] })
      .junction('J2', { type: 'give-way', roads: ['brook'] })
      .area('town', 'built-up', [[30, -10], [470, -10], [470, 470], [30, 470]], { townName: 'Lindenau' })
      // A slower car ahead in the right lane, going straight on: keep your distance or pass it on the left.
      .vehicle('lead', { path: [['avenue-w', 'fwd', 2], ['avenue-e', 'fwd', 2]], at: 55, speed: 35 })
      // Traffic the other way on the avenue, west of the junction: it never crosses the left turn.
      .vehicle('oncoming-1', { path: [['avenue-w', 'rev', 2]], at: 10, speed: 45, startSeconds: 3 })
      .vehicle('oncoming-2', { path: [['avenue-w', 'rev', 1]], at: 10, speed: 50, startSeconds: 9 })
      .start('avenue-w', 'fwd', 2, 12)
      .finish('brook', 'fwd', 1, 130)
      .build()
  );
}
