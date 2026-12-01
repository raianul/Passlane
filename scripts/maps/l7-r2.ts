import { WESTVIERTEL_JUNCTIONS, lindenau } from '../towns/eu-de.ts';

/**
 * Level 7, route 2 (Operating vehicles, medium): onto the A 71 from the
 * on-ramp (merge behind the car on the right lane). In the long bend the
 * engine dies: hazard lights on at once (↑), roll onto the hard shoulder and
 * stop, then put out the warning triangle (T), which goes further back on a
 * motorway (about 200 m). That ends the drive.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .vehicle('through', { path: [['a71-1', 'fwd', 2], ['a71-2', 'fwd', 2], ['a71-3', 'fwd', 2], ['a71-4', 'fwd', 2], ['a71-5', 'fwd', 2]], at: 200, speed: 110, triggerDistance: 470 })
    .breakdown('engine', 'a71-3', 'fwd', 350, 6)
    .avoid(...WESTVIERTEL_JUNCTIONS)
    .start('a71-auf', 'fwd', 1, 20)
    .finish('a71-5', 'fwd', 2, 300)
    .build();
}
