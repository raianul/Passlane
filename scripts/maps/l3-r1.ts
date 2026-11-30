import { lindenau } from '../towns/eu-de.ts';

/**
 * Level 3, route 1 (Priority, easy): give way to the right in the
 * Westviertel (Zone 30, no priority signs). In from the Ringstraße; at G3 a
 * car from the left waits for you; turn left twice; at G1 a car comes from
 * the right: let it go first. Out onto the ring (give way).
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .vehicle('from-left', { path: [['wv-13', 'fwd', 1], ['wv-w2', 'rev', 1]], at: 20, speed: 30, triggerDistance: 140 })
    .vehicle('from-right', { path: [['wv-n1', 'fwd', 1], ['wv-13', 'fwd', 1], ['wv-w2', 'rev', 1]], at: 10, speed: 30, triggerDistance: 130 })
    .start('ring-w2', 'fwd', 1, 30)
    .waypoint('wv-w2', 'fwd', 1, 40)
    .waypoint('wv-24', 'rev', 1, 40)
    .waypoint('wv-12', 'rev', 1, 40)
    .waypoint('wv-w1', 'rev', 1, 40)
    .finish('ring-nw', 'fwd', 1, 60)
    .build();
}
