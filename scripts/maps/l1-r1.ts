import { WESTVIERTEL_JUNCTIONS, lindenau } from '../towns/eu-de.ts';

/**
 * Level 1, route 1 (Behaviour in traffic, easy): pull away on the L 1100
 * outside Lindenau, pass the town sign, turn left onto the Ringstraße
 * (priority road), follow it round the corner, and turn right into the
 * Bahnhofstraße. You have priority at every junction (and nobody comes the
 * other way at the left turn). One car comes the other way on the ring.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .vehicle('oncoming', {
      path: [['ring-n3', 'rev', 1], ['ring-n2', 'rev', 1], ['ring-n1', 'rev', 1], ['ring-nw', 'rev', 1], ['ring-w1', 'rev', 1], ['ring-w2', 'rev', 1]],
      at: 20,
      speed: 45,
      startSeconds: 12,
    })
    .avoid(...WESTVIERTEL_JUNCTIONS)
    .start('l1100-w', 'fwd', 1, 15)
    .waypoint('ring-n1', 'fwd', 1, 50)
    .finish('bahnhof-n', 'fwd', 1, 100)
    .build();
}
