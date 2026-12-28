// Fails when a file that git would commit looks like a secret or holds a personal path.
// It prints the file and the rule only, never the value.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { findSecrets, forbiddenFile } from './patterns.mjs';

const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\0')
  .filter((f) => f && existsSync(f));

const problems = [];
for (const file of files) {
  if (forbiddenFile(file)) problems.push(`${file}: file type must not be committed`);
  for (const rule of findSecrets(readFileSync(file, 'latin1'))) problems.push(`${file}: ${rule}`);
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`OK: ${files.length} files checked, no secrets or personal paths found`);
