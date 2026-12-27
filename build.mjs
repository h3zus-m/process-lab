import fs from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, 'dist');
const staging = path.join(root, '.runtime', 'dist-staging');

const studioStudies = ['etch', 'deposition', 'generac', 'usc', 'vindeep', 'larsen', 'banco'];

export const runtimeFiles = [
  'gallery.html',
  'studio.css',
  ...studioStudies.flatMap(study => [
    `studio/${study}-preview.jpg`,
    `studio/${study}-assembled-8k.jpg`,
    `studio/${study}-exploded-8k.jpg`,
  ]),
  'index.html',
  'favicon.svg',
  'styles.css',
  'panels.css',
  'app.js',
  'tour.js',
  'assembly-controls.js',
  'models.js',
  'station-panels.js',
  'scene-3d.js',
  'story.js',
  'story-content.js',
  'film.js',
  'film-content.js',
  'figures/anova_pareto_effects.png',
  'figures/containment_scrap_reduction.png',
  'figures/ewma_microdrift_comparison.png',
  'figures/fmea_rpn_reduction.png',
  'figures/process_yield_distribution.png',
  'figures/response_surface_contour.png',
  'figures/secom_smart_fdc_results.png',
  'figures/spc_control_charts.png',
  'advisor.js',
  'data/chamber-evidence.js',
  'data/recipe-trials.bin',
  'data/recipe.wasm',
  'lab.css',
  'vendor/three.module.min.js',
  'vendor/GLTFLoader.js',
  'vendor/BufferGeometryUtils.js',
  'vendor/THREE-LICENSE.txt',
  'vendor/mediabunny.min.mjs',
  'vendor/mediabunny-LICENSE.txt',
  'media/etch-chamber-fdc.glb',
  'media/pecvd-chamber-doe.glb',
  'media/bridge-hardware.glb',
  'artifacts-qa/etch-chamber-fdc-closed.png',
  'artifacts-qa/etch-chamber-fdc-exploded.png',
  'artifacts-qa/pecvd-chamber-doe-closed.png',
  'artifacts-qa/pecvd-chamber-doe-exploded.png',
  'artifacts-qa/bridge-hardware-closed.png',
  'artifacts-qa/bridge-hardware-exploded.png',
  'artifacts-qa/bridge-generac-studio.jpg',
  'artifacts-qa/bridge-usc-studio.jpg',
  'artifacts-qa/bridge-vindeep-studio.jpg',
  'artifacts-qa/bridge-larsen-studio.jpg',
  'artifacts-qa/bridge-banco-studio.jpg',
  'artifacts-qa/bridge-generac-exploded.jpg',
  'artifacts-qa/bridge-usc-exploded.jpg',
  'artifacts-qa/bridge-vindeep-exploded.jpg',
  'artifacts-qa/bridge-larsen-exploded.jpg',
  'artifacts-qa/bridge-banco-exploded.jpg',
  'fonts/InterVariable.woff2',
  'fonts/OFL.txt',
];

const textExtensions = new Set(['.html', '.css', '.js', '.mjs', '.json', '.txt', '.svg']);
const versionedText = new Set(['.html', '.css', '.js']);
const runtimeFileSet = new Set(runtimeFiles);
const forbiddenPattern = new RegExp(
  [
    'mic' + 'ron',
    'm' + 'tv',
    'fab' + '-6',
    'fab' + '_6',
    'jr11' + '5020',
    'swab' + 'nam',
    'chang ' + 'yoon',
    'te' + 'jas',
    'mal' + 'colm',
    'inter' + 'view',
    'can' + 'didate',
    '\\u2014',
    '\\u2013',
  ].join('|'),
  'i'
);

function assertContained(target, parent) {
  const relative = path.relative(parent, path.resolve(target));
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`Unsafe build target: ${target}`);
  }
}

assertContained(dist, root);
assertContained(staging, root);

for (const relative of runtimeFiles) {
  const source = path.join(root, relative);
  if (!fs.statSync(source).isFile()) {
    throw new Error(`Missing runtime file: ${relative}`);
  }
  if (relative.endsWith('.wasm')) {
    const bytes = fs.readFileSync(source);
    if (!WebAssembly.validate(bytes) || /\.debug_|[a-z]:[\\/]/i.test(bytes.toString('latin1')))
      throw new Error('Recompile a valid, stripped WebAssembly module.');
  }
  if (textExtensions.has(path.extname(source)) && !relative.startsWith('vendor/') && !relative.startsWith('fonts/')) {
    const text = fs.readFileSync(source, 'utf8');
    const match = forbiddenPattern.exec(text);
    if (match) {
      throw new Error(`Disallowed token "${match[0]}" in ${relative}`);
    }
  }
}

const fingerprint = createHash('sha256');
fingerprint.update(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').replaceAll('\r\n', '\n'));
for (const relative of runtimeFiles) {
  const contents = fs.readFileSync(path.join(root, relative));
  fingerprint.update(relative);
  fingerprint.update('\0');
  fingerprint.update(
    textExtensions.has(path.extname(relative)) ? contents.toString('utf8').replaceAll('\r\n', '\n') : contents
  );
  fingerprint.update('\0');
}
export const release = fingerprint.digest('hex').slice(0, 12);

export function runtimeContents(relative) {
  const contents = fs.readFileSync(path.join(root, relative));
  if (!versionedText.has(path.extname(relative))) return contents;
  return Buffer.from(contents.toString('utf8').replace(
    /(['"])(\.\/[^'"\s]+\.(?:css|js|mjs|svg|woff2|html|jpg))\1/g,
    (match, quote, url) => {
      const target = path.posix.join(path.posix.dirname(relative), url);
      return runtimeFileSet.has(target) ? `${quote}${url}?v=${release}${quote}` : match;
    },
  ));
}

async function retryOnWindows(operation) {
  for (let attempt = 0; ; attempt++) {
    try {
      operation();
      return;
    } catch (error) {
      if (process.platform !== 'win32' || !['EPERM', 'EBUSY', 'ENOTEMPTY'].includes(error.code) || attempt === 5) throw error;
      await delay(100 * (attempt + 1));
    }
  }
}

await retryOnWindows(() => fs.rmSync(staging, {recursive: true, force: true}));
fs.mkdirSync(staging, {recursive: true});
for (const relative of runtimeFiles) {
  const target = path.join(staging, relative);
  fs.mkdirSync(path.dirname(target), {recursive: true});
  fs.writeFileSync(target, runtimeContents(relative));
}
await retryOnWindows(() => fs.rmSync(dist, {recursive: true, force: true}));
await retryOnWindows(() => fs.renameSync(staging, dist));
console.log(`Built ${runtimeFiles.length} verified runtime files into dist/ for release ${release}.`);
