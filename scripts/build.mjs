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
const marker = 'const CORPUS = { records: [] }; // BUILD_CORPUS';
if (!source.includes(marker)) throw new Error('Corpus build marker missing');
await Promise.all([
  writeFile(resolve(dist, 'server/index.js'), source.replace(marker, 'const CORPUS = ' + JSON.stringify(corpus) + ';')),
  copyFile(resolve(root, ".openai/hosting.json"), resolve(dist, ".openai/hosting.json")),
]);
console.log(`Built ${dist}`);
