/**
 * Development switches, read from the page URL. Only active in `npm run dev`;
 * production builds ignore them.
 *
 * - `?unlockAll`: every built level and route can be started, whatever the
 *   saved progress says. Progress is still saved as normal.
 * - `?map=<name>`: skip the menus and drive that map from src/maps (e.g. one
 *   made with the road builder). Such runs are not saved.
 * - `?traffic=high` (or `low`): use that traffic density, whatever the setting.
 */

const params = import.meta.env.DEV ? new URLSearchParams(globalThis.location?.search ?? '') : null;

export const DEV_UNLOCK_ALL: boolean = params?.has('unlockAll') ?? false;

export const DEV_MAP: string | null = params?.get('map') ?? null;

const trafficParam = params?.get('traffic');
export const DEV_TRAFFIC: 'low' | 'high' | null = trafficParam === 'low' || trafficParam === 'high' ? trafficParam : null;
