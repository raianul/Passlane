import { WESTVIERTEL_JUNCTIONS, lindenau } from '../towns/eu-de.ts';

/**
 * Level 2, route 2 (Road signs, medium): one-way streets and giving way.
 * Along the Ringstraße (priority road) past the Kirchgasse (one way towards
 * you: no entry), right into the Schlossgasse (one way, the right way), give
 * way at its end and turn right into the Marktgasse, then give way to the
 * Bahnhofstraße traffic and turn left.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .vehicle('lindenweg', { path: [['lindenweg', 'fwd', 1], ['markt-e', 'fwd', 1], ['markt-w', 'fwd', 1]], at: 10, speed: 30, triggerDistance: 330 })
    .vehicle('south-1', { path: [['bahnhof-n', 'fwd', 1], ['bahnhof-m', 'fwd', 1], ['bahnhof-s1', 'fwd', 1]], at: 10, speed: 40, triggerDistance: 300 })
    .vehicle('north-1', { path: [['bahnhof-m', 'rev', 1], ['bahnhof-n', 'rev', 1]], at: 10, speed: 40, triggerDistance: 230 })
    .avoid(...WESTVIERTEL_JUNCTIONS)
    .start('ring-n2', 'fwd', 1, 20)
    .waypoint('markt-e', 'fwd', 1, 50)
    .finish('bahnhof-m', 'fwd', 1, 70)
    .build();
}
