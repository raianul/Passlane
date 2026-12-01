import { WESTVIERTEL_JUNCTIONS, lindenau } from '../towns/eu-de.ts';

/**
 * Level 5, route 3 (Environmental protection, hard): in from the country on
 * the B 27, out of the 70 and up to 100, then look ahead and lift off early
 * for Lindenau's 50 instead of braking at the town sign. Along the
 * Hauptstraße to the lights, roll up to them off the throttle, and turn
 * right into the Bahnhofstraße, into the Umweltzone.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .avoid(...WESTVIERTEL_JUNCTIONS)
    .start('b27', 'rev', 1, 700)
    .finish('bahnhof-m', 'rev', 1, 90)
    .eco(10.2)
    .build();
}
