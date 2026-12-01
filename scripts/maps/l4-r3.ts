import { lindenau } from '../towns/eu-de.ts';

/**
 * Level 4, route 3 (Danger awareness, hard): from the B 27 into town on the
 * Hauptstraße. You pass a cyclist on the bike lane; when you turn right into
 * the Lindenweg, they are coming up behind you in your blind spot: check
 * and let them go first. In the Lindenweg the door of a parked car opens.
 * Then left into the Marktgasse. In fog (40 m visibility): low beam on, and
 * no faster than 50 km/h on the B 27 even where 70 or 100 is allowed.
 */
export default function build(): Record<string, unknown> {
  return lindenau()
    .vehicle('cyclist', { kind: 'bike', path: [['haupt-e', 'rev', 'bike'], ['haupt-m', 'rev', 'bike']], at: 25, speed: 18 })
    .parked('car-door', 'lindenweg', 'fwd', 50)
    .door('door', 'car-door', 35)
    .start('b27', 'rev', 1, 1235)
    .finish('markt-e', 'fwd', 1, 80)
    .weather('fog', 40)
    .build();
}
