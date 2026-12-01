import { WESTVIERTEL_JUNCTIONS, lindenau } from '../towns/eu-de.ts';

/**
 * Level 2, route 3 (Road signs, hard): the L 1100 from the south: no
 * overtaking behind a slow car, then 70, into Lindenau. Stop at the ring and
 * turn right, give way to the Hauptstraße / B 27 traffic and turn left, change
 * to the right lane, turn right into the Lindenweg and left into the
 * Marktgasse (one way).
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .vehicle('slow', { path: [['l1100-s', 'fwd', 1], ['bahnhof-s2', 'rev', 1]], at: 80, speed: 55 })
    .vehicle('east-1', { path: [['haupt-m', 'fwd', 2], ['haupt-e', 'fwd', 2], ['b27', 'fwd', 1]], at: 20, speed: 45, triggerDistance: 520 })
    .vehicle('west-1', { path: [['b27', 'rev', 1], ['haupt-e', 'rev', 1], ['haupt-m', 'rev', 1]], at: 1150, speed: 45, triggerDistance: 330 })
    .avoid(...WESTVIERTEL_JUNCTIONS)
    .start('l1100-s', 'fwd', 1, 30)
    .waypoint('ring-se', 'rev', 1, 200)
    .finish('markt-e', 'fwd', 1, 80)
    .build();
}
