import { MapBuilder } from '../roads/builder.ts';

/**
 * Level 2, route 2 (Road signs, medium): one-way streets and giving way.
 * Along the priority road (Zeichen 306); the first street to the right is a
 * one-way street the other way (no entry), so the route goes on to the next
 * one, a one-way street the right way. At its end, give way to the traffic
 * on the high street before turning left onto it.
 *
 *   S0 ==station(priority)== A ========= B ====== SE
 *                            ^           |
 *                     mill (one-way N)   birch (one-way S)
 *                            |           v
 *   HW ------high---------- K1 -------- K2 ------ HE
 */
export default function build(): Record<string, unknown> {
  return (
    new MapBuilder({ drivingSide: 'right', sizeM: 460 })
      .node('S0', 10, 80)
      .node('A', 160, 80)
      .node('B', 320, 80)
      .node('SE', 450, 80)
      .node('HW', 10, 360)
      .node('K1', 160, 360)
      .node('K2', 320, 360)
      .node('HE', 450, 360)
      .road('station-w', { from: 'S0', to: 'A' })
      .road('station-m', { from: 'A', to: 'B' })
      .road('station-e', { from: 'B', to: 'SE' })
      .road('mill', { from: 'K1', to: 'A', lanes: { fwd: 1, rev: 0 } })
      .road('birch', { from: 'B', to: 'K2', lanes: { fwd: 1, rev: 0 } })
      .road('high-w', { from: 'HW', to: 'K1' })
      .road('high-m', { from: 'K1', to: 'K2' })
      .road('high-e', { from: 'K2', to: 'HE' })
      // The station road and the high street are priority roads (Zeichen 306).
      .junction('A', { type: 'give-way', roads: ['mill'], prioritySign: 'priority-road' })
      .junction('B', { type: 'give-way', roads: ['birch'], prioritySign: 'priority-road' })
      .junction('K1', { type: 'give-way', roads: ['mill'], prioritySign: 'priority-road' })
      .junction('K2', { type: 'give-way', roads: ['birch'], prioritySign: 'priority-road' })
      .area('town', 'built-up', [[-10, -10], [470, -10], [470, 470], [-10, 470]], { townName: 'Lindenau' })
      // Traffic on the high street in both directions, passing K2 around the time the player gets there.
      .vehicle('east-1', { path: [['high-w', 'fwd', 1], ['high-m', 'fwd', 1], ['high-e', 'fwd', 1]], at: 10, speed: 45, startSeconds: 22 })
      .vehicle('east-2', { path: [['high-w', 'fwd', 1], ['high-m', 'fwd', 1], ['high-e', 'fwd', 1]], at: 10, speed: 45, startSeconds: 34 })
      .vehicle('west-1', { path: [['high-e', 'rev', 1], ['high-m', 'rev', 1], ['high-w', 'rev', 1]], at: 5, speed: 45, triggerDistance: 210 })
      .vehicle('west-2', { path: [['high-e', 'rev', 1], ['high-m', 'rev', 1], ['high-w', 'rev', 1]], at: 5, speed: 40, triggerDistance: 135 })
      .start('station-w', 'fwd', 1, 10)
      .finish('high-e', 'fwd', 1, 90)
      .build()
  );
}
