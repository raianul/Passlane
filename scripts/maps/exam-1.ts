import { lindenau } from '../towns/eu-de.ts';

/**
 * Exam practice, town: down the Bahnhofstraße through the lights, left into
 * the Schulstraße (Zone 30) where someone crosses its mouth, the play street,
 * the stop sign at the ring and right, give way at the Hauptstraße and turn
 * left after the oncoming traffic, right into the Lindenweg and on into the
 * Marktgasse (one way). Mixes levels 1 to 4.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .pedestrianCrossing('x-schule', 'schulstr', 'SC')
    .pedestrian('ped-schule', 'x-schule', 'left', 70, { walkIn: 10, walkOut: 12 })
    .vehicle('ring', { path: [['ring-s1', 'rev', 1], ['ring-se', 'rev', 1]], at: 120, speed: 45, triggerDistance: 300 })
    .vehicle('haupt-west', { path: [['b27', 'rev', 1], ['haupt-e', 'rev', 1], ['haupt-m', 'rev', 1]], at: 1200, speed: 45, triggerDistance: 420 })
    .vehicle('haupt-east', { path: [['haupt-m', 'fwd', 1], ['haupt-e', 'fwd', 1], ['b27', 'fwd', 1]], at: 60, speed: 45, triggerDistance: 520 })
    .start('bahnhof-n', 'fwd', 1, 20)
    .waypoint('schulstr', 'fwd', 1, 60)
    .waypoint('ring-se', 'rev', 1, 200)
    .waypoint('lindenweg', 'fwd', 1, 60)
    .finish('markt-w', 'fwd', 1, 90)
    .build();
}
