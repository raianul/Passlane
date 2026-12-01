import { WESTVIERTEL_JUNCTIONS, lindenau } from '../towns/eu-de.ts';

/**
 * Level 1, route 2 (Behaviour in traffic, medium): from the B 27 into town on
 * the two-lane Hauptstraße behind a slow car, change to the right lane in good
 * time, turn right into the Lindenweg, then left into the Marktgasse (one way,
 * the right way). You have priority at every junction.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .vehicle('slow', { path: [['b27', 'rev', 1], ['haupt-e', 'rev', 1], ['haupt-m', 'rev', 1], ['haupt-w', 'rev', 1]], at: 1265, speed: 35 })
    .vehicle('oncoming', { path: [['haupt-m', 'fwd', 2], ['haupt-e', 'fwd', 2], ['b27', 'fwd', 1]], at: 30, speed: 45, startSeconds: 4 })
    // A cyclist on the bike lane on the other side.
    .vehicle('cyclist', { kind: 'bike', path: [['haupt-m', 'fwd', 'bike'], ['haupt-e', 'fwd', 'bike']], at: 40, speed: 18, startSeconds: 2 })
    .avoid(...WESTVIERTEL_JUNCTIONS)
    .start('b27', 'rev', 1, 1235)
    .finish('markt-e', 'fwd', 1, 80)
    .build();
}
