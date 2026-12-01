import { lindenau } from '../towns/eu-de.ts';

/**
 * Level 4, route 1 (Danger awareness, easy): into the Schulstraße (Zone 30)
 * past parked cars. A ball rolls into the road from between them and a child
 * runs after it: slow right down and be ready to stop. Then the play street,
 * the stop sign, and left onto the ring.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .parked('p1', 'schulstr', 'fwd', 110)
    .parked('p2', 'schulstr', 'fwd', 122)
    .parked('p3', 'schulstr', 'fwd', 152)
    .parked('p4', 'schulstr', 'fwd', 164)
    .ball('ball', 'schulstr', 'fwd', 137, 40)
    .start('bahnhof-s1', 'fwd', 1, 15)
    .finish('ring-se', 'rev', 1, 160)
    .build();
}
