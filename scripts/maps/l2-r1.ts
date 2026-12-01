import { WESTVIERTEL_JUNCTIONS, lindenau } from '../towns/eu-de.ts';

/**
 * Level 2, route 1 (Road signs, easy): signs that set the speed. From the
 * Bahnhofstraße turn left into the Schulstraße (Zone 30), follow it into the
 * play street Am Anger (walking pace), stop at the stop sign and turn left onto
 * the Ringstraße.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .vehicle('ring', { path: [['ring-sw', 'rev', 1], ['ring-s1', 'rev', 1], ['ring-se', 'rev', 1]], at: 150, speed: 45, triggerDistance: 420 })
    .avoid(...WESTVIERTEL_JUNCTIONS)
    .start('bahnhof-s1', 'fwd', 1, 15)
    .finish('ring-se', 'rev', 1, 160)
    .build();
}
