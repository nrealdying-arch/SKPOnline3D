// Copies the game client from the map project into this repo:
//   npm run import:game -- <path to skpmap>     (default: ../skpmap)
// It only reads the source folder, and replaces src/game and tests here.
import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const source = resolve(process.argv[2] ?? '../skpmap');
if (!existsSync(join(source, 'src/game/index.html'))) {
  console.error(`${join(source, 'src/game/index.html')} not found: the game has no page to build yet`);
  process.exit(1);
}

for (const dir of ['src/game', 'tests']) {
  if (!existsSync(join(source, dir))) continue;
  rmSync(dir, { recursive: true, force: true });
  cpSync(join(source, dir), dir, { recursive: true });
  console.log(`copied ${dir}`);
}

const theirs = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'));
const ours = JSON.parse(readFileSync('package.json', 'utf8'));
for (const [name, version] of Object.entries(theirs.dependencies ?? {})) {
  if (ours.dependencies?.[name] !== version) {
    console.warn(`package.json differs: run  npm install "${name}@${version}"`);
  }
}
