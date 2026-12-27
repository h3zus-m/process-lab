// Run after the normal build. Only the prepared public files in dist are read.
// This edition opens from disk without a server or relaxed browser settings.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, 'dist');
const out = path.join(root, '.runtime', 'portable');
function inventory(directory) {
  return fs.readdirSync(directory, {recursive:true, withFileTypes:true})
    .filter(entry => entry.isFile())
    .map(entry => path.relative(directory, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort();
}
const files = inventory(dist);
const read = name => fs.readFileSync(path.join(dist, name));
const text = name => read(name).toString('utf8');
const encoded = (type, bytes) => 'data:' + type + ';base64,' + bytes.toString('base64');
const entry = text('index.html');
const tag = entry.match(/<script type="module" src="\.\/app\.js\?v=([a-f0-9]+)"><\/script>/);
if (!tag) throw new Error('Expected a versioned app.js in the built index.');
const version = '?v=' + tag[1];

function changeOnce(source, marker, replacement) {
  const index = source.indexOf(marker);
  if (index < 0 || source.lastIndexOf(marker) !== index)
    throw new Error('Check portable resource binding for ' + marker);
  return source.replace(marker, () => replacement);
}

// Browsers block module requests and fetches between local files. Map each
// import to one shared module, including dynamic imports and vendor libraries.
const imports = {};
const modules = files.filter(file => /\.m?js$/.test(file));
for (const file of modules) {
  let source = text(file).replace(/(['"])(\.\.?\/[^'"\s?]+\.m?js)(\?v=[a-f0-9]+)?\1/g,
    (_, quote, specifier, stamp) => {
      const target = path.posix.join(path.posix.dirname(file), specifier);
      if (stamp !== version || !modules.includes(target)) throw new Error('Missing or stale module ' + target);
      return quote + 'lab/' + target + quote;
    });
  if (file === 'scene-3d.js') {
    source = changeOnce(source, "loader.loadAsync('./media/'+stations[id].asset+'.glb'+release)",
      "loader.loadAsync(document.getElementById('media/'+stations[id].asset+'.glb').textContent)");
  }
  if (file === 'station-panels.js') {
    source = changeOnce(source, 'fetch("./data/" + name + new URL(import.meta.url).search, {signal:AbortSignal.timeout(8000)})',
      'fetch(document.getElementById("data/" + name).textContent)');
  }
  if (file === 'story.js') {
    // Drawing neighboring local files would prevent the browser from saving
    // a frame. Use a compact assembled preview only when live graphics fail.
    source = changeOnce(source, 'loadImage(selection.still())',
      `loadImage(document.getElementById('studio/' + (selection.station === 'bridge'
        ? selection.role : selection.station) + '-preview.jpg').textContent)`);
    source = changeOnce(source, 'loadImage(fig.src)',
      "loadImage(document.getElementById(fig.src.slice(2)).textContent)");
    source = changeOnce(source, 'Studio still and written explanation.',
      'Assembled studio preview and written explanation.');
  }
  imports['lab/' + file] = encoded('text/javascript', Buffer.from(source));
}

// Keep the original binary bytes outside the module URLs. Read them lazily
// through the same model loader and trial evaluator used on the hosted page.
const types = {'.glb':'model/gltf-binary', '.bin':'application/octet-stream', '.wasm':'application/wasm'};
const binaries = files.filter(file => Object.hasOwn(types, path.extname(file)));
if (binaries.filter(file => file.endsWith('.glb')).length !== 3 ||
    !binaries.includes('data/recipe-trials.bin') || !binaries.includes('data/recipe.wasm'))
  throw new Error('Incomplete model or trial bundle.');
const filmImages = files.filter(file => /^(?:figures\/[^/]+\.png|studio\/[^/]+-preview\.jpg)$/.test(file));
const embeddedTypes = {...types, '.jpg':'image/jpeg', '.png':'image/png'};
const scripts = [...binaries, ...filmImages].map(file =>
  '<script type="application/octet-stream" id="' + file + '">' + encoded(embeddedTypes[path.extname(file)], read(file)) + '</script>');
scripts.push('<script type="importmap">' + JSON.stringify({imports}) + '</script>',
  '<script type="module">import "lab/app.js";</script>');

// Images stay as neighboring files, so the full-size gallery only loads on
// demand. The font is embedded in its stylesheets for local browser policies.
const font = 'fonts/InterVariable.woff2';
const fontUrl = encoded('font/woff2', read(font));
const outputs = files.filter(file => !modules.includes(file) && !binaries.includes(file));
for (const file of outputs) {
  const target = path.join(out, file);
  fs.mkdirSync(path.dirname(target), {recursive:true});
  if (file === 'index.html') {
    fs.writeFileSync(target, changeOnce(entry, tag[0], scripts.join('\n  ')));
  } else if (file.endsWith('.css')) {
    fs.writeFileSync(target, text(file).replaceAll('./' + font + version, fontUrl));
  } else {
    fs.copyFileSync(path.join(dist, file), target);
  }
}
if (text('index.html') !== entry) throw new Error('Build changed. Rerun after the build finishes.');
if (inventory(out).join('\n') !== outputs.join('\n'))
  throw new Error('Unexpected files in .runtime/portable. Check the output before packaging.');
console.log('Prepared .runtime/portable/index.html for release ' + tag[1] +
  ' (' + outputs.length + ' files, ' + modules.length + ' modules and ' + binaries.length + ' binaries embedded).');
