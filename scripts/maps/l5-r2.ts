import { WESTVIERTEL_JUNCTIONS, lindenau } from '../towns/eu-de.ts';

/**
 * Level 5, route 2 (Environmental protection, medium): along the two-lane
 * Hauptstraße behind a car (keep a steady speed instead of braking and
 * accelerating), through the lights, then left into the Lindenweg after the
 * oncoming car and into the Umweltzone, on along the Marktgasse.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .vehicle('lead', { path: [['haupt-w', 'fwd', 1], ['haupt-m', 'fwd', 1], ['haupt-e', 'fwd', 1]], at: 90, speed: 40 })
    .vehicle('oncoming', { path: [['haupt-e', 'rev', 1], ['haupt-m', 'rev', 1]], at: 40, speed: 45, triggerDistance: 330 })
    .avoid(...WESTVIERTEL_JUNCTIONS)
    .start('haupt-w', 'fwd', 2, 20)
    .waypoint('lindenweg', 'fwd', 1, 60)
    .finish('markt-w', 'fwd', 1, 90)
    .eco(9.5)
    .build();
}
