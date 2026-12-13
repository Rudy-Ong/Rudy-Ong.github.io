// Runs the shiritori tests: bundles the TypeScript modules with esbuild
// (which ships with Vite), then runs each test file against the word list.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
for (const m of ['game', 'speech', 'ui']) {
  await build({ entryPoints: [join(root, 'src/shiritori', `${m}.ts`)], bundle: true, format: 'esm', outfile: join(here, '.build', `${m}.mjs`), logLevel: 'warning' });
}
const words = join(root, 'public/shiritori/words.json');
let failed = false;
for (const t of ['rules', 'speech', 'ui']) {
  console.log(`\n# ${t}`);
  try { execFileSync(process.execPath, [join(here, `${t}.test.mjs`), words], { stdio: 'inherit' }); } catch { failed = true; }
}
process.exit(failed ? 1 : 0);
