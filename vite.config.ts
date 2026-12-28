import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Written into index.html so the post-deploy check knows which build is live.
process.env.VITE_BUILD ??= process.env.GITHUB_SHA ?? 'dev';

export default defineConfig({
  root: fromRoot('src/game'),
  // GitHub Pages serves the site under /SKPOnline3D/; the workflow sets this.
  base: process.env.VITE_BASE_PATH || '/',
  // The Vite root is src/game, but .env lives at the repo root.
  envDir: fromRoot('.'),
  server: {
    port: 5173,
    // The dev server may read these folders only, so server/ is never served.
    fs: { allow: [fromRoot('src/game'), fromRoot('shared'), fromRoot('node_modules')] },
  },
  build: {
    outDir: fromRoot('dist'),
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 900,
  },
  test: { root: fromRoot('.'), include: ['tests/**/*.test.ts'] },
});
