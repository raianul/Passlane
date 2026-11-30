import { parseTiledMap } from '../core/world/tiled';
import type { World } from '../core/world/world';

/** Every Tiled map in src/maps, by name (file name without .tmj), as raw JSON text. */
const RAW_MAPS: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>('../maps/*.tmj', { query: '?raw', import: 'default', eager: true })).map(
    ([path, text]) => [path.replace(/^.*\/(.+)\.tmj$/, '$1'), text],
  ),
);

export function hasMap(name: string): boolean {
  return Object.hasOwn(RAW_MAPS, name);
}

/** Parses a map into the core world model. Throws on an unknown name or a bad map. */
export function loadMap(name: string): World {
  const raw = RAW_MAPS[name];
  if (raw === undefined) throw new Error(`No map named "${name}" in src/maps`);
  return parseTiledMap(JSON.parse(raw));
}
