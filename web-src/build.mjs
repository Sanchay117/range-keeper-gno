// Bundles the hero scene with the parts of three.js it uses into site/js/hero-scene.js.
// Run from the repo root: node web-src/build.mjs (needs `npm install` in web-src first).
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

await build({
  entryPoints: [here('./hero-scene.js')],
  outfile: here('../site/js/hero-scene.js'),
  bundle: true,
  format: 'esm',
  minify: true,
  target: 'es2020',
  legalComments: 'eof',
  logLevel: 'info',
});

// The hero's poster (site/img/hero-scene.jpg) is the scene's still frame: serve the repo root
// (python3 -m http.server), open web-src/poster.html in headless Chrome at 1256x1432 with
// --force-prefers-reduced-motion and --screenshot, then save it as a JPEG.
