// Builds every map defined in scripts/maps/*.ts (each default-exports a
// function returning a Tiled map from the road builder) into src/maps/<name>.tmj.
// Run: npm run maps:build   (Node 23.6+ runs the TypeScript directly)

import { readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const defs = join(root, 'scripts', 'maps');
const only = process.argv[2];

for (const file of readdirSync(defs).filter((f) => f.endsWith('.ts')).sort()) {
  const name = file.replace(/\.ts$/, '');
  if (only && name !== only) continue;
  const { default: build } = await import(pathToFileURL(join(defs, file)).href);
  const out = join(root, 'src', 'maps', `${name}.tmj`);
  writeFileSync(out, JSON.stringify(build(), null, 1) + '\n');
  console.log(`Wrote ${out}`);
}
