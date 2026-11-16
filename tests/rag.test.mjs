import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';
const origin = 'https://example.test';
const post = body => new Request(origin + '/api/interpret', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body) });
test('complete corpus has 100 unique sourced poems and bilingual readings', async () => {
  const data = await (await worker.fetch(new Request(origin + '/api/catalog'), {})).json();
  assert.equal(data.records.length,100);
  assert.deepEqual(data.records.map(r=>r.number),Array.from({length:100},(_,i)=>i+1));
  assert.equal(new Set(data.records.map(r=>r.id)).size,100);
  for(const r of data.records) {
    assert.equal(r.original_zh.length,4);
    assert.ok(r.original_zh.every(x=>Array.from(x).length===7));
    assert.equal(r.translation_en.length,4);
    assert.equal(r.line_meanings_zh.length,4);
    assert.ok(r.translation_en.every(x=>x.trim()) && r.line_meanings_zh.every(x=>x.trim()));
    for(const key of ['plain_meaning_zh','plain_meaning_en','allusion_summary_zh','cultural_note_en','traditional_explanation']) assert.ok(r[key]?.trim(),`${r.number} missing ${key}`);
    assert.equal(r.reflections_zh.length,2); assert.equal(r.reflections_en.length,2);
    assert.ok(r.sources.length>=3);
    assert.ok(r.sources.every(s=>['http:','https:'].includes(new URL(s.url).protocol)));
    assert.ok(r.sources.some(s=>s.url===r.source.url));
    assert.equal(r.verification.evidence_tier,(r.number<=10 || r.number===47)?'official_journal':'secondary_compared');
    assert.equal(r.verification.temple_endorsement,false);
  }
  assert.deepEqual(data.records.slice(0,10).filter(r=>r.fortune_level===null).map(r=>r.number),[3,7,10]);
  assert.equal(data.records[99].fortune_level,null);
  assert.ok(data.records[3].related_allusions[0].includes('荊釵記'));
  assert.equal((await (await worker.fetch(new Request(origin+'/api/health'),{})).json()).indexedPoemCount,100);
});
test('unknown systems/lots and oversized questions fail before model calls', async () => {
  assert.equal((await worker.fetch(post({systemId:'jiazi-60',poemNumber:1}),{})).status,400);
  for(const n of [0,101,-1,1.5,'100']) assert.equal((await worker.fetch(post({systemId:'lungshan-guanyin-100',poemNumber:n}),{})).status,404);
  assert.equal((await worker.fetch(post({systemId:'lungshan-guanyin-100',poemNumber:100}),{})).status,503);
  assert.equal((await worker.fetch(post({systemId:'lungshan-guanyin-100',poemNumber:1,question:'x'.repeat(501)}),{})).status,400);
  assert.equal((await worker.fetch(post({systemId:'lungshan-guanyin-100',poemNumber:1}),{})).status,503);
});
test('RAG ranks only selected-lot chunks, grounds the LLM, and caches only public vectors', async () => {
  const originalFetch=globalThis.fetch, calls=[];
  globalThis.fetch=async(url,opts)=>{
    const body=JSON.parse(opts.body); calls.push({url,body});
    if(url.endsWith('/embeddings')) { const values=Array.isArray(body.input)?body.input:[body.input]; return new Response(JSON.stringify({data:values.map((_,i)=>({index:i,embedding:[1,i+1]}))})); }
    return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({summary:'A reading.',allusion:'Separate documented stories.',story:'Cultural context.',reflections:['What matters?','What can you examine?']})}}]}));
  };
  try {
    for(const n of [4,100,4]) {
      const response=await worker.fetch(post({systemId:'lungshan-guanyin-100',poemNumber:n,question:'private question sample',language:'en',topic:'career'}),{OPENAI_API_KEY:'test-only-not-a-real-key'});
      assert.equal(response.status,200); const result=await response.json();
      assert.equal(result.record.number,n); assert.equal(result.retrieval.length,3);
      assert.ok(result.retrieval.every(x=>x.id.startsWith('lungshan-guanyin-100-'+String(n).padStart(3,'0'))));
      assert.ok(result.sources.some(source=>source.url===result.record.source.url));
      assert.ok(!JSON.stringify(result).includes('private question sample'));
    }
    const docBatches=calls.filter(c=>c.url.endsWith('/embeddings')&&Array.isArray(c.body.input));
    assert.equal(docBatches.length,2); assert.ok(docBatches.every(c=>c.body.input.length===8));
    assert.ok(docBatches.every(c=>!JSON.stringify(c.body.input).includes('private question sample')));
    const generations=calls.filter(c=>c.url.endsWith('/chat/completions'));
    assert.equal(generations.length,3); assert.ok(generations.every(c=>c.body.store===false));
    assert.ok(generations[0].body.messages[1].content.includes('荊釵記'));
    const lastLotPrompt=JSON.parse(generations[1].body.messages[1].content);
    assert.equal(lastLotPrompt.lot,100);
    assert.equal(lastLotPrompt.evidenceTier,'secondary_compared');
    assert.ok(lastLotPrompt.traditionalCommentary.includes('滿籤'));
    assert.ok(generations[1].body.messages[0].content.includes('Never call secondary text an official temple interpretation'));
  } finally {globalThis.fetch=originalFetch;}
});
