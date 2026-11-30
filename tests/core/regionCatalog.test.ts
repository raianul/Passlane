import { describe, expect, it } from 'vitest';
import { initialRegion, parseRegionCatalog } from '../../src/core/regionCatalog';
import regions from '../../src/regions/regions.json';

const has = (ids: string[]) => (id: string) => ids.includes(id);

describe('parseRegionCatalog', () => {
  it('reads the shipped catalog: EU-DE available, Bangladesh coming soon', () => {
    const catalog = parseRegionCatalog(regions, has(['eu-de']));
    expect(catalog.map((r) => [r.id, r.status])).toEqual([
      ['eu-de', 'available'],
      ['bd', 'coming-soon'],
    ]);
    expect(catalog[1]).toMatchObject({ nameKey: 'region.bd.name', detailKey: 'region.bd.detail' });
  });

  it('refuses an available region without its config, duplicates, bad status, or nothing available', () => {
    expect(() => parseRegionCatalog({ regions: [{ id: 'x', status: 'available' }] }, has([]))).toThrow(/incomplete/);
    expect(() => parseRegionCatalog({ regions: [{ id: 'a', status: 'available' }, { id: 'a', status: 'coming-soon' }] }, has(['a']))).toThrow(/duplicate/);
    expect(() => parseRegionCatalog({ regions: [{ id: 'a', status: 'soon' }] }, has(['a']))).toThrow(/status/);
    expect(() => parseRegionCatalog({ regions: [{ id: 'a', status: 'coming-soon' }] }, has([]))).toThrow(/at least one/);
    expect(() => parseRegionCatalog({}, has([]))).toThrow(/array/);
  });
});

describe('initialRegion', () => {
  const catalog = parseRegionCatalog(
    { regions: [{ id: 'a', status: 'coming-soon' }, { id: 'b', status: 'available' }, { id: 'c', status: 'available' }] },
    has(['b', 'c']),
  );

  it('uses the saved choice when it is available', () => {
    expect(initialRegion(catalog, 'c').id).toBe('c');
  });

  it('otherwise the first available region', () => {
    expect(initialRegion(catalog, null).id).toBe('b');
    expect(initialRegion(catalog, 'a').id).toBe('b');
    expect(initialRegion(catalog, 'gone').id).toBe('b');
  });
});
