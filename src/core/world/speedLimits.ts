import { pointInPolygon, type Vec2 } from '../geometry';
import { angleDiff } from '../math';
import type { DefaultSpeedLimits } from '../region';
import type { Zone, ZoneType } from './world';

/**
 * The speed limit at a point. Zones overlap (a signed limit inside a town,
 * a speed zone inside a town), so the most specific one wins, in this order:
 * play street, signed limit, motorway, speed zone, built-up area; outside all
 * of them the rural limit. On a motorway without a signed limit the region's
 * motorway limit applies (Infinity: none). A signed limit wins even when it is higher than the town
 * limit (Zeichen 274 can allow 70 inside a town).
 */

export type LimitSource = Exclude<ZoneType, 'no-overtaking'> | 'rural';

export interface SpeedLimit {
  /** m/s */
  limit: number;
  source: LimitSource;
}

const PRECEDENCE: readonly LimitSource[] = ['play-street', 'speed-limit', 'motorway', 'speed-zone', 'built-up'];

/** A one-way limit applies to traffic heading within this angle of its direction. */
const DIRECTION_TOLERANCE = Math.PI / 2;

export function speedLimitAt(zones: readonly Zone[], defaults: DefaultSpeedLimits, p: Vec2, heading: number): SpeedLimit {
  const here = zones.filter(
    (z) =>
      pointInPolygon(p, z.polygon) && (z.direction === null || Math.abs(angleDiff(heading, z.direction)) < DIRECTION_TOLERANCE),
  );
  for (const type of PRECEDENCE) {
    const zone = here.find((z) => z.type === type);
    if (!zone) continue;
    switch (type) {
      case 'play-street':
        return { limit: defaults.playStreet, source: type };
      case 'built-up':
        return { limit: defaults.builtUp, source: type };
      case 'motorway':
        return { limit: defaults.motorway, source: type };
      default:
        return { limit: zone.limit ?? defaults.builtUp, source: type };
    }
  }
  return { limit: defaults.rural, source: 'rural' };
}
