import { MapBuilder } from '../roads/builder.ts';

/**
 * Level 3, route 2 (Priority, medium): along the priority road, turn left
 * into School Street: let the oncoming cars pass first, and the pedestrian
 * crossing School Street. At the ring road give way (sign) and turn right,
 * then turn right into Church Street, where someone is crossing.
 *
 *   RW ------ J2 ======= ring ====== J3 ===== RE
 *             |                      |
 *          school                  church
 *             |
 *   MW ====== J1 ======= main ====== J4 ===== ME
 *                                    |
 *                                   mill
 */
export default function build(): Record<string, unknown> {
  return (
    new MapBuilder({ drivingSide: 'right', sizeM: 460 })
      .node('MW', 10, 320)
      .node('J1', 160, 320)
      .node('J4', 330, 320)
      .node('ME', 450, 320)
      .node('MS', 330, 450)
      .node('J2', 160, 120)
      .node('RW', 10, 120)
      .node('J3', 330, 120)
      .node('RE', 450, 120)
      .node('CS', 330, 240)
      .road('main-w', { from: 'MW', to: 'J1' })
      .road('main-m', { from: 'J1', to: 'J4' })
      .road('main-e', { from: 'J4', to: 'ME' })
      .road('mill', { from: 'J4', to: 'MS' })
      .road('school', { from: 'J1', to: 'J2' })
      .road('ring-w', { from: 'J2', to: 'RW' })
      .road('ring-m', { from: 'J2', to: 'J3' })
      .road('ring-e', { from: 'J3', to: 'RE' })
      .road('church', { from: 'J3', to: 'CS' })
      // The main road and the ring road are priority roads (Zeichen 306).
      .junction('J1', { type: 'give-way', roads: ['school'], prioritySign: 'priority-road' })
      .junction('J4', { type: 'give-way', roads: ['mill'], prioritySign: 'priority-road' })
      .junction('J2', { type: 'give-way', roads: ['school'], prioritySign: 'priority-road' })
      .junction('J3', { type: 'give-way', roads: ['church'], prioritySign: 'priority-road' })
      .area('town', 'built-up', [[-10, -10], [470, -10], [470, 470], [-10, 470]])
      .pedestrianCrossing('x-school', 'school', 'J1')
      .pedestrian('ped-school', 'x-school', 'right', 45)
      .pedestrianCrossing('x-church', 'church', 'J3')
      .pedestrian('ped-church', 'x-church', 'left', 45)
      // Oncoming on the main road when the player wants to turn left at J1.
      .vehicle('oncoming-1', { path: [['main-m', 'rev', 1], ['main-w', 'rev', 1]], at: 20, speed: 45, startSeconds: 3 })
      .vehicle('oncoming-2', { path: [['main-e', 'rev', 1], ['main-m', 'rev', 1], ['main-w', 'rev', 1]], at: 10, speed: 45, startSeconds: 4 })
      // Ring road traffic both ways around J2 and J3.
      .vehicle('ring-east', { path: [['ring-w', 'rev', 1], ['ring-m', 'fwd', 1], ['ring-e', 'fwd', 1]], at: 10, speed: 45, triggerDistance: 175 })
      .vehicle('ring-west', { path: [['ring-e', 'rev', 1], ['ring-m', 'rev', 1], ['ring-w', 'fwd', 1]], at: 5, speed: 45, triggerDistance: 330 })
      .start('main-w', 'fwd', 1, 10)
      .finish('church', 'fwd', 1, 70)
      .build()
  );
}
