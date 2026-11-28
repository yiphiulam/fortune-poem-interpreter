import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const root=new URL('../',import.meta.url);
const parse=async path=>JSON.parse(await readFile(new URL(path,root),'utf8'));
const corpus=await parse('data/lungshan-poems.json'),editorial=await parse('data/editorial-english-revisions.json');
const bundle=await build({entryPoints:[new URL('worker/grounded-translations.js',root).pathname.replace(/^\/([A-Za-z]:)/,'$1')],bundle:true,format:'esm',platform:'node',write:false});
const {anchorIdentity,validateDraft}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
assert.equal(editorial.records.length,100);
assert.equal(new Set(editorial.records.map(r=>r.number)).size,100);
for(const edit of editorial.records) {
  const record=corpus.records.find(r=>r.number===edit.number),identity=await anchorIdentity(record);
  if(process.argv.includes('--refresh-anchor-hashes')) edit.expected_anchor_hash=identity.anchorHash;
  else assert.equal(edit.expected_anchor_hash,identity.anchorHash,'Chinese anchor changed: '+edit.number);
  validateDraft({...edit,line_basis:record.line_meanings_zh.map((basis_zh,i)=>({line:i+1,basis_zh,rationale_en:edit.line_rationales_en[i]}))},record);
  assert.deepEqual(record.translation_en,edit.verse_en);
  assert.equal(record.cultural_note_en,edit.allusion_en);
  assert.equal(record.plain_meaning_en,edit.core_meaning_en);
}
if(process.argv.includes('--refresh-anchor-hashes')) await writeFile(new URL('data/editorial-english-revisions.json',root),JSON.stringify(editorial,null,2)+'\n','utf8');
console.log('Validated 100 versioned Chinese anchors and English editorial records; no model calls.');
