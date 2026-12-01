import { WESTVIERTEL_JUNCTIONS, lindenau } from '../towns/eu-de.ts';

/**
 * Level 7, route 1 (Operating vehicles): in from the country on the B 27 at
 * 100. The engine dies: hazard lights on at once (↑), use the speed left to
 * roll to the side and stop, then put out the warning triangle (T), which
 * goes about 100 m back (StVO §15). That ends the drive.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .vehicle('behind', { path: [['b27', 'rev', 1]], at: 5, speed: 90, startSeconds: 14 })
    .breakdown('engine', 'b27', 'rev', 260, 5)
    .avoid(...WESTVIERTEL_JUNCTIONS)
    .start('b27', 'rev', 1, 20)
    .finish('b27', 'rev', 1, 1200)
    .build();
}
