/**
 * The regions the player can choose from (src/regions/regions.json), in
 * order. A region is `available` (its config folder exists and it can be
 * played) or `coming-soon` (shown, not playable). Names and descriptions
 * are i18n keys derived from the ID: `region.<id>.name`, `region.<id>.detail`.
 */

export type RegionStatus = 'available' | 'coming-soon';

export interface RegionEntry {
  id: string;
  status: RegionStatus;
  nameKey: string;
  detailKey: string;
}

/** Validates regions.json. `hasConfig` tells whether a region's config folder is complete. */
export function parseRegionCatalog(raw: unknown, hasConfig: (id: string) => boolean): RegionEntry[] {
  if (typeof raw !== 'object' || raw === null || !Array.isArray((raw as Record<string, unknown>).regions)) {
    throw new Error('regions.json: "regions" must be an array');
  }
  const seen = new Set<string>();
  const entries = ((raw as Record<string, unknown>).regions as unknown[]).map((r, i): RegionEntry => {
    const where = `regions.json region ${i + 1}`;
    if (typeof r !== 'object' || r === null) throw new Error(`${where}: expected an object`);
    const { id, status } = r as Record<string, unknown>;
    if (typeof id !== 'string' || id === '') throw new Error(`${where}: "id" is required`);
    if (seen.has(id)) throw new Error(`${where}: duplicate id "${id}"`);
    seen.add(id);
    if (status !== 'available' && status !== 'coming-soon') throw new Error(`${where}: "status" must be "available" or "coming-soon"`);
    if (status === 'available' && !hasConfig(id)) throw new Error(`${where}: "${id}" is available but src/regions/${id} is incomplete`);
    return { id, status, nameKey: `region.${id}.name`, detailKey: `region.${id}.detail` };
  });
  if (!entries.some((e) => e.status === 'available')) throw new Error('regions.json: at least one region must be available');
  return entries;
}

/** The region to start with: the saved choice if it is still available, else the first available one. */
export function initialRegion(catalog: readonly RegionEntry[], saved: string | null): RegionEntry {
  const available = catalog.filter((e) => e.status === 'available');
  return available.find((e) => e.id === saved) ?? (available[0] as RegionEntry);
}
