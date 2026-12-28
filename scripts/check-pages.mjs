// Fails when the built site is not safe to publish on GitHub Pages.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { findSecrets, forbiddenFile } from './patterns.mjs';

const dist = process.argv[2] ?? 'dist';
const problems = [];

if (!existsSync(join(dist, 'index.html'))) {
  console.error(`${dist}/index.html not found: build the client first`);
  process.exit(1);
}

const files = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => join(e.parentPath, e.name).slice(join(dist, '/').length).replaceAll('\\', '/'));

for (const file of files) {
  if (forbiddenFile(file) || /(^|\/)(server|node_modules)\//.test(file) || /(^|\/)\.env/.test(file)) {
    problems.push(`${file}: must not be published`);
  }
  for (const rule of findSecrets(readFileSync(join(dist, file), 'latin1'))) problems.push(`${file}: ${rule}`);
}

for (const icon of existsSync(join(dist, 'manifest.webmanifest')) ? JSON.parse(readFileSync(join(dist, 'manifest.webmanifest'), 'utf8')).icons : [{ src: 'manifest.webmanifest' }]) {
  if (!files.includes(icon.src)) problems.push(`${icon.src}: missing`);
}

const base = process.env.VITE_BASE_PATH;
if (base && !readFileSync(join(dist, 'index.html'), 'utf8').includes(`src="${base}assets/`)) {
  problems.push(`index.html does not load its scripts from ${base}`);
}

// Pages is served over https, so browsers block plain ws:// and http:// servers,
// and localhost would point at each player's own computer.
for (const [name, scheme] of [['VITE_WS_URL', 'wss:'], ['VITE_API_URL', 'https:']]) {
  const value = process.env[name];
  if (!value) {
    console.log(`::warning::${name} is not set: the site is published without a game server (guest mode)`);
    continue;
  }
  const url = URL.canParse(value) ? new URL(value) : null;
  if (url?.protocol !== scheme || /^(localhost|127\.|\[::1\])/.test(url.hostname)) {
    problems.push(`${name} must be a public ${scheme}// address`);
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`OK: ${files.length} files are safe to publish`);
