import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const compiler = process.env.ZIG || 'zig';
const names = ['samples','equations','windows','counts','evaluate'];
execFileSync(compiler, ['c++','-target','wasm32-freestanding','-std=c++17','-O3',
  '-fno-exceptions','-fno-rtti','-nostdlib','-ffp-contract=off','-Wl,--no-entry',
  '-Wl,--strip-all','-Wl,--export-memory', ...names.map(name => '-Wl,--export=' + name),
  'simulation/recipe.cpp','-o','data/recipe.wasm'], {cwd:root,stdio:'inherit'});
