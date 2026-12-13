// Bundles main, preload and each feature's renderer pages into dist/ with esbuild. Type checking
// is separate (`npm run typecheck`) so starting the app stays fast.
import { build, context } from 'esbuild';
import { copyFile, mkdir } from 'fs/promises';
import { pathToFileURL } from 'url';

const watch = process.argv.includes('--watch');

const common = { bundle: true, sourcemap: true, target: 'es2022', logLevel: 'warning' };
const browser = { ...common, platform: 'browser', format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' } };

/** Renderer pages: [entry, html]. Output is dist/<entry name>.js (+ .css if it imports CSS). */
export const pages = [
  ['src/features/whip/renderer/overlay.ts', 'src/features/whip/renderer/overlay.html'],
  ['src/features/mascot/renderer/mascot.ts', 'src/features/mascot/renderer/mascot.html'],
  ['src/features/palette/renderer/palette.tsx', 'src/features/palette/renderer/palette.html'],
  ['src/features/toasts/renderer/toasts.tsx', 'src/features/toasts/renderer/toasts.html'],
  ['src/features/usage/renderer/usage.tsx', 'src/features/usage/renderer/usage.html'],
  ['src/features/help/renderer/help.tsx', 'src/features/help/renderer/help.html'],
];

export const targets = [
  // dbus-next stays a runtime dependency (loaded lazily on Linux only).
  { ...common, entryPoints: ['src/main/main.ts'], outfile: 'dist/main.js', platform: 'node', format: 'cjs', external: ['electron', 'dbus-next'] },
  // Sandboxed preloads can't require local files, so it must be a single bundle.
  { ...common, entryPoints: ['src/preload/preload.ts'], outfile: 'dist/preload.js', platform: 'node', format: 'cjs', external: ['electron'] },
  ...pages.map(([entry]) => ({ ...browser, entryPoints: [entry], outdir: 'dist', minify: entry.endsWith('.tsx') })),
];

export const copyPages = async () => {
  await mkdir('dist', { recursive: true });
  await Promise.all(pages.map(([, html]) => copyFile(html, `dist/${html.split('/').pop()}`)));
};

// Run directly (not imported by dev.mjs).
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await copyPages();
  if (watch) {
    for (const t of targets) await (await context(t)).watch();
    console.log('Watching src/ ... (HTML pages are copied at start only; `npm run dev` does more)');
  } else {
    await Promise.all(targets.map((t) => build(t)));
  }
}
