import type { TrafficDensity } from '../core/world/busyTraffic';
import { DEV_TRAFFIC } from './devFlags';
import type { RouteRef } from './events';
import { loadTraffic } from './save';

/** Traffic for a run: exam practice is always high; otherwise the player's setting (or ?traffic= in dev). */
export function trafficFor(route: RouteRef): TrafficDensity {
  return route.exam !== undefined ? 'high' : (DEV_TRAFFIC ?? loadTraffic());
}
