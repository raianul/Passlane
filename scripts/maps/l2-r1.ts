import { WESTVIERTEL_JUNCTIONS, lindenau } from '../towns/eu-de.ts';

/**
 * Level 2, route 1 (Road signs, easy): signs that set the speed, and a
 * roundabout. From the Bahnhofstraße turn left into the Schulstraße (Zone 30),
 * follow it into the play street Am Anger (walking pace), stop at the stop
 * sign and go straight on across the Ringstraße, out of town. At the
 * roundabout (Zeichen 215 under 205) give way to the car coming round, go in
 * without indicating, and take the 2nd exit onto the Zubringer, indicating
 * before it.
 */
export default function build(): Record<string, unknown> {
  return (
    lindenau()
      .vehicle('ring', { path: [['ring-sw', 'rev', 1], ['ring-s1', 'rev', 1], ['ring-se', 'rev', 1]], at: 150, speed: 45, triggerDistance: 420 })
      // Coming in on the Zubringer and round past the player's entry, out onto the Rückweg.
      .vehicle('round', {
        path: [['zubringer', 'rev', 1], ['ZJ-ring-2', 'fwd', 1], ['ZJ-ring-3', 'fwd', 1], ['rueckweg', 'rev', 1]],
        at: 790,
        speed: 50,
        triggerDistance: 110,
      })
      .avoid(...WESTVIERTEL_JUNCTIONS)
      .start('bahnhof-s1', 'fwd', 1, 15)
      .finish('zubringer', 'fwd', 1, 150)
      .build()
  );
}
