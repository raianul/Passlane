import { lindenau } from '../towns/eu-de.ts';

/**
 * Exam practice, country into town: the B 27 at 100, behind a slow car where
 * overtaking is banned, the 70 through the bends, into Lindenau on the
 * Hauptstraße, right at the lights into the Bahnhofstraße (Umweltzone), give
 * way at the ring and turn left, then left into the Westviertel (Zone 30,
 * give way to the right). Mixes levels 1 to 5.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .vehicle('slow', { path: [['b27', 'rev', 1], ['haupt-e', 'rev', 2], ['haupt-m', 'rev', 2]], at: 120, speed: 60 })
    .vehicle('ring-east', { path: [['ring-n1', 'fwd', 1], ['ring-n2', 'fwd', 1], ['ring-n3', 'fwd', 1]], at: 20, speed: 45, triggerDistance: 260 })
    .vehicle('from-right', { path: [['wv-24', 'rev', 1], ['wv-12', 'rev', 1]], at: 20, speed: 30, triggerDistance: 120 })
    .start('b27', 'rev', 1, 20)
    .waypoint('bahnhof-n', 'rev', 1, 60)
    .waypoint('wv-n2', 'fwd', 1, 40)
    .finish('wv-24', 'fwd', 1, 50)
    .build();
}
