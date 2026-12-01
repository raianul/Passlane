import { WESTVIERTEL_JUNCTIONS, lindenau } from '../towns/eu-de.ts';

/**
 * Level 6, route 2 (Technology, medium): back from the motorway exit on the
 * Rückweg, through the tunnel: low beam on before the portal (Zeichen 327),
 * with oncoming traffic in the tunnel. Then the roundabout (2nd exit) and up
 * into Lindenau.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .vehicle('oncoming', { path: [['rueckweg', 'rev', 1]], at: 300, speed: 70, triggerDistance: 450 })
    .avoid(...WESTVIERTEL_JUNCTIONS)
    .start('rueckweg', 'fwd', 1, 300)
    .finish('zubringer-n', 'rev', 1, 60)
    .build();
}
