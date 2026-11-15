import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';
const origin = 'https://example.test';
const post = body => new Request(origin + '/api/interpret', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body) });
test('official corpus preserves ten four-line texts and unprinted grades', async () => {
  const data = await (await worker.fetch(new Request(origin + '/api/catalog'), {})).json();
  assert.equal(data.records.length,10);
  assert.deepEqual(data.records.map(r=>r.number),[1,2,3,4,5,6,7,8,9,10]);
  for(const r of data.records) { assert.equal(r.original_zh.length,4); assert.ok(r.original_zh.every(x=>Array.from(x).length===7)); assert.equal(r.translation_en.length,4); assert.ok(r.source.url.startsWith('https://www.lungshan.org.tw/')); }
  assert.deepEqual(data.records.filter(r=>r.fortune_level===null).map(r=>r.number),[3,7,10]);
  assert.ok(data.records[3].related_allusions[0].includes('荊釵記'));
});
test('unknown systems/lots and oversized questions fail before model calls', async () => {
  assert.equal((await worker.fetch(post({systemId:'jiazi-60',poemNumber:1}),{})).status,400);
  assert.equal((await worker.fetch(post({systemId:'lungshan-guanyin-100',poemNumber:11}),{})).status,404);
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
    for(const n of [4,10,4]) {
      const response=await worker.fetch(post({systemId:'lungshan-guanyin-100',poemNumber:n,question:'private question sample',language:'en',topic:'career'}),{OPENAI_API_KEY:'test-only-not-a-real-key'});
      assert.equal(response.status,200); const result=await response.json();
      assert.equal(result.record.number,n); assert.equal(result.retrieval.length,3);
      assert.ok(result.retrieval.every(x=>x.id.startsWith('lungshan-guanyin-100-'+String(n).padStart(3,'0'))));
      assert.equal(result.sources[0].url,result.record.source.url);
      assert.ok(!JSON.stringify(result).includes('private question sample'));
    }
    const docBatches=calls.filter(c=>c.url.endsWith('/embeddings')&&Array.isArray(c.body.input));
    assert.equal(docBatches.length,2); assert.ok(docBatches.every(c=>c.body.input.length===7));
    assert.ok(docBatches.every(c=>!JSON.stringify(c.body.input).includes('private question sample')));
    const generations=calls.filter(c=>c.url.endsWith('/chat/completions'));
    assert.equal(generations.length,3); assert.ok(generations.every(c=>c.body.store===false));
    assert.ok(generations[0].body.messages[1].content.includes('荊釵記'));
  } finally {globalThis.fetch=originalFetch;}
});
