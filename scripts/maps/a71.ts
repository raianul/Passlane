import { lindenau } from '../towns/eu-de.ts';

/**
 * Motorway route (A 71): out of town, through the roundabout at ZJ (2nd exit) onto the Zubringer, onto the motorway at
 * the on-ramp (merge from the acceleration lane, giving way to the car
 * coming up on the right lane), along it (keep right), off at the exit and
 * back on the Rückweg, through the roundabout again (2nd exit) towards town. Not a level route: meant for exam practice (later); open with ?map=a71.
 */
export default function build(): Record<string, unknown> {
  return (
    lindenau()
      // Through traffic on the right lane that the player merges behind or ahead of.
      .vehicle('through', { path: [['a71-1', 'fwd', 2], ['a71-2', 'fwd', 2], ['a71-3', 'fwd', 2], ['a71-4', 'fwd', 2], ['a71-5', 'fwd', 2]], at: 200, speed: 110, triggerDistance: 470 })
      // Oncoming traffic on the other carriageway.
      .vehicle('north-1', { path: [['a71-5', 'rev', 2], ['a71-4', 'rev', 2], ['a71-3', 'rev', 2], ['a71-2', 'rev', 2], ['a71-1', 'rev', 2]], at: 50, speed: 110, triggerDistance: 800 })
      .vehicle('north-2', { path: [['a71-5', 'rev', 1], ['a71-4', 'rev', 1], ['a71-3', 'rev', 1], ['a71-2', 'rev', 1], ['a71-1', 'rev', 1]], at: 10, speed: 130, triggerDistance: 700 })
      .start('ring-se', 'fwd', 1, 380)
      // Onto the motorway (the roundabout would otherwise turn the route straight back).
      .waypoint('a71-auf', 'fwd', 1, 100)
      .finish('zubringer-n', 'rev', 1, 70)
      .build()
  );
}
