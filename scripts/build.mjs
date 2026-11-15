import { copyFile, mkdir, rm, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");
await rm(dist, { recursive: true, force: true });
await mkdir(resolve(dist, "server"), { recursive: true });
await mkdir(resolve(dist, ".openai"), { recursive: true });
const corpus = JSON.parse(await readFile(resolve(root, 'data/lungshan-poems.json'), 'utf8'));
const source = await readFile(resolve(root, 'worker/index.js'), 'utf8');
const [html, css, script] = await Promise.all([
  readFile(resolve(root, 'frontend/index.html'), 'utf8'),
  readFile(resolve(root, 'frontend/styles.css'), 'utf8'),
  readFile(resolve(root, 'frontend/app.js'), 'utf8'),
]);
const page = html.replace('<!-- STYLES -->', () => '<style>' + css + '</style>')
  .replace('<!-- SCRIPT -->', () => '<script>' + script + '</script>');
const artwork = Object.fromEntries(await Promise.all(
  ['temple', 'bamboo', 'mirror', 'mooncups'].map(async name =>
    [name, (await readFile(resolve(root, 'artwork', name + '.webp'))).toString('base64')])
));
const bindings = [
  ["const page = ''; // BUILD_PAGE", 'page', page],
  ['const artwork = {}; // BUILD_ARTWORK', 'artwork', artwork],
  ['const CORPUS = { records: [] }; // BUILD_CORPUS', 'CORPUS', corpus],
];
let bundled = source;
for (const [marker, name, value] of bindings) {
  if (!bundled.includes(marker)) throw new Error('Build marker missing: ' + name);
  bundled = bundled.replace(marker, () => 'const ' + name + ' = ' + JSON.stringify(value) + ';');
}
await Promise.all([
  writeFile(resolve(dist, 'server/index.js'), bundled),
  copyFile(resolve(root, ".openai/hosting.json"), resolve(dist, ".openai/hosting.json")),
]);
console.log(`Built ${dist}`);
