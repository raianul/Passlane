import { WESTVIERTEL_JUNCTIONS, lindenau } from '../towns/eu-de.ts';

/**
 * Level 7, route 3 (Operating vehicles, hard): the L 1100 at dusk, low beam
 * on before pulling away (StVO §17 Abs. 1), behind no one and with traffic
 * coming. The engine dies on the open road: hazard lights on at once (↑),
 * roll to the side and stop, then put out the warning triangle (T), about
 * 100 m back (StVO §15). In the half-light a car standing in the lane is
 * seen late: that is what the lights and the triangle are for.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .vehicle('oncoming', { path: [['l1100-s', 'rev', 1]], at: 900, speed: 80, triggerDistance: 700 })
    .vehicle('behind', { path: [['l1100-s', 'fwd', 1]], at: 5, speed: 80, startSeconds: 12 })
    .breakdown('engine', 'l1100-s', 'fwd', 640, 5)
    .avoid(...WESTVIERTEL_JUNCTIONS)
    .start('l1100-s', 'fwd', 1, 250)
    .finish('l1100-s', 'fwd', 1, 1700)
    .dusk()
    .build();
}
