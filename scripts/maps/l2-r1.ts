import { MapBuilder, bend } from '../roads/builder.ts';

/**
 * Level 2, route 1 (Road signs, easy): signs that set the speed. Into town
 * (50), turn right into a Zone 30, through a short play street (walking
 * pace), out of the zone, and stop at the stop sign before turning left onto
 * the ring road. One car on the ring road.
 *
 *   W ---------- J1 -------- E
 *                 |
 *     N           |  Zone 30
 *     |           |
 *     J3 --play--´
 *     |
 *     S
 *
 * No give-way-to-the-right junctions (level 3); the zone has none.
 */
export default function build(): Record<string, unknown> {
  return (
    new MapBuilder({ drivingSide: 'right', sizeM: 420 })
      .node('W', 10, 80)
      .node('J1', 220, 80)
      .node('E', 410, 80)
      .node('J3', 40, 300)
      .node('N', 40, 140)
      .node('S', 40, 410)
      .road('main-w', { from: 'W', to: 'J1' })
      .road('main-e', { from: 'J1', to: 'E' })
      .road('res', { from: 'J1', to: 'J3', via: [[220, 180], ...bend([220, 180], [220, 300], [120, 300], 12)] })
      .road('ring-n', { from: 'J3', to: 'N' })
      .road('ring-s', { from: 'J3', to: 'S' })
      .junction('J1', { type: 'give-way', roads: ['res'] })
      .junction('J3', { type: 'stop', roads: ['res'] })
      .area('town', 'built-up', [[25, -10], [430, -10], [430, 430], [25, 430]], { townName: 'Lindenau' })
      .area('zone30', 'speed-zone', [[70, 100], [430, 100], [430, 430], [70, 430]], { limit: 30 })
      .area('play', 'play-street', [[85, 285], [125, 285], [125, 315], [85, 315]])
      .vehicle('oncoming', { path: [['main-e', 'rev', 1], ['main-w', 'rev', 1]], at: 40, speed: 45, startSeconds: 4 })
      .vehicle('ring', { path: [['ring-n', 'rev', 1], ['ring-s', 'fwd', 1]], at: 20, speed: 40, triggerDistance: 150 })
      .start('main-w', 'fwd', 1, 8)
      .finish('ring-s', 'fwd', 1, 70)
      .build()
  );
}
