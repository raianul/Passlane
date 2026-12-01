import { lindenau } from '../towns/eu-de.ts';

/**
 * Level 3, route 2 (Priority, medium): on the Ringstraße turn left into the
 * Westviertel across the oncoming traffic, where someone is crossing; through
 * the Westviertel (give way to the right); give way onto the ring and turn
 * right behind a cyclist (keep your distance, don't squeeze past), then right
 * into the Bahnhofstraße once the cyclist has gone straight on, where
 * someone is crossing.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .pedestrianCrossing('x-wv1', 'wv-w1', 'WV1')
    .pedestrian('ped-wv1', 'x-wv1', 'left', 70, { walkIn: 10, walkOut: 12 })
    .pedestrianCrossing('x-bahnhof', 'bahnhof-n', 'BN')
    .pedestrian('ped-bahnhof', 'x-bahnhof', 'right', 70, { walkIn: 10, walkOut: 12 })
    .vehicle('oncoming-1', { path: [['ring-w2', 'fwd', 1], ['ring-w1', 'fwd', 1], ['ring-nw', 'fwd', 1], ['ring-n1', 'fwd', 1]], at: 40, speed: 45, startSeconds: 8 })
    .vehicle('oncoming-2', { path: [['ring-w2', 'fwd', 1], ['ring-w1', 'fwd', 1], ['ring-nw', 'fwd', 1], ['ring-n1', 'fwd', 1]], at: 10, speed: 45, startSeconds: 11 })
    .vehicle('ring-east', { path: [['ring-nw', 'fwd', 1], ['ring-n1', 'fwd', 1], ['ring-n2', 'fwd', 1], ['ring-n3', 'fwd', 1]], at: 20, speed: 45, triggerDistance: 200 })
    .vehicle('ring-west', { path: [['ring-n3', 'rev', 1], ['ring-n2', 'rev', 1], ['ring-n1', 'rev', 1]], at: 20, speed: 45, triggerDistance: 260 })
    // A cyclist on the Schutzstreifen ahead on the north ring, going straight on at the Bahnhofstraße:
    // don't squeeze past, and let them through before turning right.
    .vehicle('cyclist', { kind: 'bike', path: [['ring-n2', 'fwd', 'bike'], ['ring-n3', 'fwd', 'bike']], at: 25, speed: 18, triggerDistance: 60 })
    .start('ring-n1', 'rev', 1, 30)
    .waypoint('wv-w1', 'fwd', 1, 50)
    .waypoint('wv-n2', 'rev', 1, 40)
    .finish('bahnhof-n', 'fwd', 1, 100)
    .build();
}
