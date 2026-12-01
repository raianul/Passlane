import { lindenau } from '../towns/eu-de.ts';

/**
 * Level 4, route 2 (Danger awareness, medium): down the Bahnhofstraße
 * through the lights. A school bus stands at its stop with its hazard lights
 * on: pass it at walking pace, and a child runs out in front of it. Further
 * on, the door of a parked car opens. It is raining: low beam on before
 * pulling away, and the wet road needs longer to stop.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .parked('bus', 'bahnhof-s1', 'fwd', 70, { kind: 'bus', hazardLights: true })
    .runner('child', 'bahnhof-s1', 'fwd', 92, 35)
    .parked('car-door', 'bahnhof-s2', 'fwd', 50)
    .door('door', 'car-door', 35)
    .start('bahnhof-n', 'fwd', 1, 20)
    .finish('bahnhof-s2', 'fwd', 1, 120)
    .weather('rain', 100)
    .build();
}
