/**
 * Level and route definitions from a region's levels/levels.json. Each level
 * matches one topic of the theory test and has 3 routes of increasing
 * difficulty (CLAUDE.md, Levels). A level without routes is not built yet.
 */

export interface RouteDef {
  id: string;
  /** Name of the map in src/maps (without .tmj). */
  map: string;
}

export interface LevelDef {
  id: string;
  /** 1-based level number shown to the player. */
  number: number;
  /** i18n key of the topic, e.g. "level.1.topic". */
  topicKey: string;
  routes: RouteDef[];
}

export interface LevelsConfig {
  levels: LevelDef[];
  /** Routes per complete level. */
  routesPerLevel: number;
  /** Exam practice: routes mixing rules from all levels; one is picked at random each time. */
  exam: RouteDef[];
}

export function parseLevelsConfig(raw: unknown): LevelsConfig {
  if (typeof raw !== 'object' || raw === null) throw new Error('levels.json: expected an object');
  const r = raw as Record<string, unknown>;
  const routesPerLevel = r.routesPerLevel;
  if (typeof routesPerLevel !== 'number' || !Number.isInteger(routesPerLevel) || routesPerLevel < 1) {
    throw new Error('levels.json: "routesPerLevel" must be a whole number from 1');
  }
  if (!Array.isArray(r.levels)) throw new Error('levels.json: "levels" must be an array');
  const ids = new Set<string>();
  const levels = r.levels.map((lv: unknown, i: number): LevelDef => {
    const where = `levels.json level ${i + 1}`;
    if (typeof lv !== 'object' || lv === null) throw new Error(`${where}: expected an object`);
    const l = lv as Record<string, unknown>;
    if (typeof l.id !== 'string' || l.id === '') throw new Error(`${where}: "id" is required`);
    if (l.number !== i + 1) throw new Error(`${where}: "number" must be ${i + 1} (levels are listed in order)`);
    if (typeof l.topicKey !== 'string' || l.topicKey === '') throw new Error(`${where}: "topicKey" is required`);
    if (!Array.isArray(l.routes)) throw new Error(`${where}: "routes" must be an array`);
    if (l.routes.length !== 0 && l.routes.length !== routesPerLevel) {
      throw new Error(`${where}: needs ${routesPerLevel} routes (or none while it is not built)`);
    }
    const routes = l.routes.map((rt: unknown, k: number): RouteDef => parseRoute(rt, `${where} route ${k + 1}`, ids));
    return { id: l.id, number: l.number as number, topicKey: l.topicKey, routes };
  });
  const rawExam = r.exam ?? [];
  if (!Array.isArray(rawExam)) throw new Error('levels.json: "exam" must be an array of routes');
  const exam = rawExam.map((rt: unknown, k: number) => parseRoute(rt, `levels.json exam route ${k + 1}`, ids));
  return { levels, routesPerLevel, exam };
}

function parseRoute(rt: unknown, rw: string, ids: Set<string>): RouteDef {
  if (typeof rt !== 'object' || rt === null) throw new Error(`${rw}: expected an object`);
  const o = rt as Record<string, unknown>;
  if (typeof o.id !== 'string' || o.id === '') throw new Error(`${rw}: "id" is required`);
  if (typeof o.map !== 'string' || o.map === '') throw new Error(`${rw}: "map" is required`);
  if (ids.has(o.id)) throw new Error(`${rw}: duplicate route id "${o.id}"`);
  ids.add(o.id);
  return { id: o.id, map: o.map };
}
