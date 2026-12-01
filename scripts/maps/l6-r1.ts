import { WESTVIERTEL_JUNCTIONS, lindenau } from '../towns/eu-de.ts';

/**
 * Level 6, route 1 (Technology, easy): down the Bahnhofstraße through the
 * lights. Just past them the red oil pressure lamp comes on: pull over
 * safely into the parking strip (or to the kerb), stop, and switch the
 * engine off (E). That ends the drive; driving on is a serious fault.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .avoid(...WESTVIERTEL_JUNCTIONS)
    .warningLamp('oil', 'bahnhof-s1', 'fwd', 20, 6)
    .start('bahnhof-n', 'fwd', 1, 20)
    .finish('bahnhof-s2', 'fwd', 1, 120)
    .build();
}
