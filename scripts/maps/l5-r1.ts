import { WESTVIERTEL_JUNCTIONS, lindenau } from '../towns/eu-de.ts';

/**
 * Level 5, route 1 (Environmental protection, easy): start the engine and
 * pull away at once (no warming up at a standstill), accelerate gently, into
 * the Umweltzone down the Bahnhofstraße, and roll up to the lights at the
 * Hauptstraße off the throttle. Straight on to the finish.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .avoid(...WESTVIERTEL_JUNCTIONS)
    .start('bahnhof-n', 'fwd', 1, 20)
    .finish('bahnhof-s1', 'fwd', 1, 110)
    .eco(9.0)
    .build();
}
