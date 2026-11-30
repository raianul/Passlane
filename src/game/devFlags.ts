/**
 * Development switches, read from the page URL. Only active in `npm run dev`;
 * production builds ignore them.
 *
 * - `?unlockAll`: every built level and route can be started, whatever the
 *   saved progress says. Progress is still saved as normal.
 */

const params = import.meta.env.DEV ? new URLSearchParams(globalThis.location?.search ?? '') : null;

export const DEV_UNLOCK_ALL: boolean = params?.has('unlockAll') ?? false;
