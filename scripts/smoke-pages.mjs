// Checks the live site after a deploy: the page and its files answer 200, and nothing private is published.
// Usage: node scripts/smoke-pages.mjs https://owner.github.io/repo/ [commit]
import { pathToFileURL } from 'node:url';
import { findSecrets } from './patterns.mjs';

export const PRIVATE = ['.env', '.env.local', '.env.production', 'server/.env', 'server/.env.example', 'server/package.json', 'server/src/index.ts', 'server/data/skp.sqlite', 'data/skp.sqlite', 'skp.sqlite', '.git/config', 'package.json'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function smoke(site, { commit = '', tries = 12, wait = 10_000, get = fetch, log = console.log } = {}) {
  const base = site.endsWith('/') ? site : site + '/';
  const url = (path) => new URL(path, base).href;
  const problems = [];
  const load = async (path) => {
    for (let i = 1; ; i++) {
      try {
        const r = await get(url(path), { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(20_000) });
        if (r.status < 500 && r.status !== 429) return r;
        if (i >= 4) return r;
      } catch (e) {
        if (i >= 4) throw e;
      }
      await sleep(Math.min(wait, 2000));
    }
  };

  // Pages can serve the previous build for a short time, so wait for this commit.
  let html = '';
  for (let i = 1; i <= tries; i++) {
    const r = await load(`?smoke=${commit || 'x'}-${i}`);
    html = r.status === 200 ? await r.text() : '';
    if (html && (!commit || html.includes(commit))) break;
    log(`try ${i}/${tries}: HTTP ${r.status}${html ? ', still the previous build' : ''}`);
    if (i === tries) return { ok: false, problems: [html ? `the site does not serve commit ${commit}` : `${base} answered ${r.status}`] };
    await sleep(wait);
  }
  for (const rule of findSecrets(html)) problems.push(`index.html: ${rule}`);

  const files = new Set(['manifest.webmanifest', 'world/index.json', 'world/grid.skp']);
  for (const [, path] of html.matchAll(/(?:src|href)="([^"]+)"/g)) if (!/^(https?:|data:|#)/.test(path)) files.add(url(path));
  if (![...files].some((f) => f.includes('/assets/') && f.endsWith('.js'))) problems.push('index.html loads no script');
  for (const path of files) {
    if (!url(path).startsWith(base)) {
      problems.push(`${path}: outside the site`);
      continue;
    }
    const r = await load(path);
    if (r.status !== 200) {
      problems.push(`${path}: HTTP ${r.status}`);
      continue;
    }
    const text = Buffer.from(await r.arrayBuffer()).toString('latin1');
    for (const rule of findSecrets(text)) problems.push(`${path}: ${rule}`);
    if (path.endsWith('manifest.webmanifest')) for (const icon of JSON.parse(text).icons) {
      const q = await load(icon.src);
      if (q.status !== 200) problems.push(`${icon.src}: HTTP ${q.status}`);
    }
  }
  for (const path of PRIVATE) {
    const r = await load(path);
    if (r.status !== 404) problems.push(`${path}: must not exist, HTTP ${r.status}`);
  }
  return { ok: !problems.length, problems, files: files.size };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const site = process.argv[2];
  if (!site) {
    console.error('usage: node scripts/smoke-pages.mjs <site address> [commit]');
    process.exit(1);
  }
  const r = await smoke(site, { commit: process.argv[3] });
  if (!r.ok) {
    console.error(r.problems.join('\n'));
    process.exit(1);
  }
  console.log(`OK: ${site} answers 200, ${r.files} files loaded, ${PRIVATE.length} private paths are absent`);
}
