import { lindenau } from '../towns/eu-de.ts';

/**
 * Level 3, route 3 (Priority, hard): the two-lane Hauptstraße to the lights:
 * change to the left lane, turn left on green after the oncoming cars, up the
 * Bahnhofstraße, give way at the Ringstraße and turn right, where someone is
 * crossing.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .pedestrianCrossing('x-ring', 'ring-n3', 'BN')
    // Coming up the Bahnhofstraße pavement and crossing the ring's mouth.
    .pedestrian('ped-ring', 'x-ring', 'right', 75, { walkIn: 10, walkOut: 12 })
    .vehicle('lead', { path: [['haupt-w', 'fwd', 2], ['haupt-m', 'fwd', 2]], at: 70, speed: 35 })
    .vehicle('oncoming-1', { path: [['haupt-m', 'rev', 1], ['haupt-w', 'rev', 1]], at: 60, speed: 45, startSeconds: 4 })
    .vehicle('oncoming-2', { path: [['haupt-m', 'rev', 2], ['haupt-w', 'rev', 2]], at: 40, speed: 40, startSeconds: 7 })
    .vehicle('ring-west', { path: [['ring-n4', 'rev', 1], ['ring-n3', 'rev', 1], ['ring-n2', 'rev', 1]], at: 20, speed: 45, triggerDistance: 250 })
    // An oncoming cyclist on the bike lane: also let them through before turning left.
    .vehicle('cyclist', { kind: 'bike', path: [['haupt-m', 'rev', 'bike'], ['haupt-w', 'rev', 'bike']], at: 120, speed: 18, startSeconds: 10 })
    .start('haupt-w', 'fwd', 2, 15)
    .finish('ring-n3', 'fwd', 1, 120)
    .build();
}
