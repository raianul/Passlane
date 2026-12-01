import { WESTVIERTEL_JUNCTIONS, lindenau } from '../towns/eu-de.ts';

/**
 * Level 6, route 3 (Technology, hard): the L 1100 from the south at dusk
 * (low beam on before pulling away, StVO §17 Abs. 1), through the winding 70
 * stretch. After a bend a tree comes down across your lane: brake fully and
 * stop before it, then switch the hazard lights on (↑) to warn the traffic
 * behind. That ends the drive.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .vehicle('oncoming', { path: [['l1100-s', 'rev', 1]], at: 500, speed: 70, triggerDistance: 600 })
    .obstacle('tree', 'l1100-s', 'fwd', 1180, 50)
    .avoid(...WESTVIERTEL_JUNCTIONS)
    .start('l1100-s', 'fwd', 1, 760)
    .finish('l1100-s', 'fwd', 1, 1700)
    .dusk()
    .build();
}
