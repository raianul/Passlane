import { WESTVIERTEL_JUNCTIONS, lindenau } from '../towns/eu-de.ts';

/**
 * Level 1, route 3 (Behaviour in traffic, hard): the B 27 from the country:
 * 100, a signed 70 through the bends, behind a car (keep your distance), into
 * Lindenau. Turn right onto the Ringstraße, follow it round, and turn left
 * into the Schlossgasse (one way, the right way). You have priority at every junction.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .vehicle('lead', { path: [['b27', 'rev', 1], ['haupt-e', 'rev', 1], ['haupt-m', 'rev', 1]], at: 90, speed: 80, startSeconds: 1 })
    .vehicle('oncoming', { path: [['haupt-e', 'fwd', 2], ['b27', 'fwd', 1]], at: 20, speed: 50, startSeconds: 6 })
    .avoid(...WESTVIERTEL_JUNCTIONS)
    .start('b27', 'rev', 1, 20)
    .finish('schlossgasse', 'fwd', 1, 100)
    .build();
}
