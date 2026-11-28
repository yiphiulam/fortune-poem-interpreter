import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../dist/server/index.js';
const origin = 'https://example.test';
const post = body => new Request(origin + '/api/interpret', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body) });
const migration = readFileSync(new URL('../drizzle/0000_ai_budget.sql', import.meta.url), 'utf8');

function withBudget() {
  const db = new DatabaseSync(':memory:');
  db.exec(migration);
  return {
    db,
    env: {
      OPENAI_API_KEY: 'test-only-not-a-real-key',
      DB: {
        prepare(sql) {
          const statement = db.prepare(sql);
          return { bind(cents, limit) {
            return { run() {
              const { changes } = statement.run({ 1: cents, 2: limit });
              return { success: true, meta: { changes } };
            } };
          } };
        },
      },
    },
  };
}
test('complete corpus has 100 unique sourced poems and bilingual readings', async () => {
  const data = await (await worker.fetch(new Request(origin + '/api/catalog'), {})).json();
  assert.equal(data.records.length,100);
  assert.deepEqual(data.records.map(r=>r.number),Array.from({length:100},(_,i)=>i+1));
  assert.equal(new Set(data.records.map(r=>r.id)).size,100);
  for(const r of data.records) {
    assert.equal(r.original_zh.length,4);
    assert.ok(r.original_zh.every(x=>Array.from(x).length===7));
    assert.equal(r.translation_en.length,4);
    assert.equal(r.close_translation_en.length,4);
    assert.ok(r.translation_en.every(line => typeof line === 'string' && line.trim()));
    assert.match(r.translation_status, /review pending/);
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
  const third = data.records[2];
  assert.equal(third.original_zh[0], '衝風冒雨去還歸');
  assert.equal(third.original_zh[1], '役役勞身似燕兒');
  assert.match(third.translation_en[1], /swallow building its nest/);
  assert.match(third.translation_en[3], /nest gives way/);
  assert.match(third.plain_meaning_en, /foundations/);
  assert.match(third.cultural_note_en, /Yan is a state name/);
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
  const { db, env } = withBudget();
  const originalFetch=globalThis.fetch, calls=[];
  globalThis.fetch=async(url,opts)=>{
    const body=JSON.parse(opts.body); calls.push({url,body});
    if(url.endsWith('/embeddings')) { const values=Array.isArray(body.input)?body.input:[body.input]; return new Response(JSON.stringify({data:values.map((_,i)=>({index:i,embedding:[1,i+1]}))})); }
    if (body.response_format?.json_schema?.name === 'evaluate_evidence') {
      const input = JSON.parse(body.messages[1].content);
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({
        sufficient: true, missing: [], relevantIds: input.passages.map(passage => passage.id),
      }) } }] });
    }
    return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({summary:'A reading.',allusion:'Separate documented stories.',story:'Cultural context.',reflections:['What matters?','What can you examine?']})}}]}));
  };
  try {
    for(const n of [4,100,4]) {
      const response=await worker.fetch(post({systemId:'lungshan-guanyin-100',poemNumber:n,question:'private question sample',language:'en',topic:'career'}),env);
      assert.equal(response.status,200); const result=await response.json();
      assert.equal(result.record.number,n); assert.equal(result.retrieval.length,3);
      assert.equal(result.agentic.engine, 'langgraph');
      assert.equal(result.agentic.retrievalRounds, 1);
      assert.deepEqual(result.agentic.trace, ['PLAN', 'RETRIEVE', 'EVALUATE', 'GENERATE']);
      assert.ok(result.retrieval.every(x=>x.id.startsWith('lungshan-guanyin-100-'+String(n).padStart(3,'0'))));
      assert.ok(result.sources.some(source=>source.url===result.record.source.url));
      assert.ok(!JSON.stringify(result).includes('private question sample'));
    }
    const docBatches=calls.filter(c=>c.url.endsWith('/embeddings')&&Array.isArray(c.body.input));
    assert.equal(docBatches.length,2); assert.ok(docBatches.every(c=>c.body.input.length===8));
    assert.ok(docBatches.every(c=>!JSON.stringify(c.body.input).includes('private question sample')));
    const generations=calls.filter(c=>c.body.response_format?.json_schema?.name === 'fortune_reading');
    assert.equal(generations.length,3); assert.ok(generations.every(c=>c.body.store===false));
    const lastLotPrompt=JSON.parse(generations[1].body.messages[1].content);
    assert.equal(lastLotPrompt.lot,100);
    assert.equal(lastLotPrompt.evidenceTier,'secondary_compared');
    assert.equal(lastLotPrompt.contextualEnglish.length, 4);
    assert.ok(lastLotPrompt.retrievedPassages.includes('Chinese line meaning:'));
    assert.equal(lastLotPrompt.traditionalCommentary, undefined);
    assert.match(generations[1].body.messages[0].content, /No practitioner interviews have been collected/);
    assert.ok(docBatches.every(call => call.body.input[0].includes('Chinese line meaning:')));
    assert.ok(generations[1].body.messages[0].content.includes('Never call secondary text an official temple interpretation'));
  } finally {globalThis.fetch=originalFetch; db.close();}
});

test('readings and cards share a persistent cap; blocked calls never reach OpenAI', async () => {
  const { db, env } = withBudget();
  const originalFetch = globalThis.fetch;
  const poem = { systemId: 'lungshan-guanyin-100', poemNumber: 4 };
  const card = () => new Request(origin + '/api/card-art', {
    method: 'POST', body: JSON.stringify({ ...poem, style: 'ink' }),
  });
  const total = () => db.prepare('SELECT reserved_cents FROM ai_budget').get().reserved_cents;
  const calls = [];
  globalThis.fetch = async url => {
    calls.push(url);
    return Response.json({ data: [{ b64_json: 'dGVzdA==' }] });
  };
  try {
    db.exec('INSERT INTO ai_budget (id, reserved_cents) VALUES (1, 909)');
    assert.equal((await worker.fetch(card(), env)).status, 200);
    assert.equal(total(), 917);
    assert.equal((await worker.fetch(card(), env)).status, 429);
    const unmetered = await worker.fetch(post(poem), { OPENAI_API_KEY: env.OPENAI_API_KEY });
    assert.equal(unmetered.status, 503);
    assert.equal((await unmetered.json()).error, 'BUDGET_UNAVAILABLE');
    assert.deepEqual(calls, ['https://api.openai.com/v1/images/generations']);

    const attempts = await Promise.all([worker.fetch(post(poem), env), worker.fetch(post(poem), env)]);
    // The admitted read encounters the intentionally incomplete mock. The other stops before OpenAI.
    assert.deepEqual(attempts.map(response => response.status).sort(), [429, 502]);
    assert.equal(total(), 920);
    assert.equal((await worker.fetch(card(), env)).status, 429);
    assert.equal((await worker.fetch(post(poem), env)).status, 429);
    assert.equal(total(), 920);
    assert.equal((await worker.fetch(new Request(origin + '/api/catalog'), env)).status, 200);
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
  }
});

for (const supportedAfterRewrite of [true, false]) {
  test('agent rewrites once and ' + (supportedAfterRewrite ? 'answers on round two' : 'stops with insufficient evidence after round two'), async () => {
    const { db, env } = withBudget();
    const originalFetch = globalThis.fetch;
    const calls = [];
    let evaluations = 0;
    const rewritten = '燕子築巢 崩塌 基礎不穩 文化解釋';
    globalThis.fetch = async (url, options) => {
      const body = JSON.parse(options.body);
      calls.push({ url, body });
      if (url.endsWith('/embeddings')) {
        const values = Array.isArray(body.input) ? body.input : [body.input];
        return Response.json({ data: values.map((_, index) => ({ index, embedding: [1, index + 1] })) });
      }
      const name = body.response_format.json_schema.name;
      let result;
      if (name === 'evaluate_evidence') {
        evaluations++;
        const passages = JSON.parse(body.messages[1].content).passages;
        const sufficient = supportedAfterRewrite && evaluations === 2;
        result = { sufficient, missing: sufficient ? [] : ['allusion'], relevantIds: passages.map(passage => passage.id) };
      } else if (name === 'rewrite_query') {
        result = { query: rewritten };
      } else {
        assert.equal(name, 'fortune_reading');
        result = { summary: 'Read the imagery in context.', allusion: 'A documented context.', story: 'A cultural note.', reflections: ['What can change?', 'What support is available?'] };
      }
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(result) } }] });
    };
    try {
      const response = await worker.fetch(post({
        systemId: 'lungshan-guanyin-100', poemNumber: 3,
        question: 'private test question that must stay request-local', language: 'en',
        maxRetrievalRounds: 99,
      }), env);
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal(result.agentic.retrievalRounds, 2);
      assert.equal(result.agentic.maxRetrievalRounds, 2);
      assert.equal(result.agentic.status, supportedAfterRewrite ? 'supported' : 'insufficient_evidence');
      assert.deepEqual(result.agentic.trace, [
        'PLAN', 'RETRIEVE', 'EVALUATE', 'REWRITE', 'RETRIEVE', 'EVALUATE',
        supportedAfterRewrite ? 'GENERATE' : 'UNCERTAIN',
      ]);
      assert.deepEqual(result.agentic.rounds.map(round => round.sufficient), [false, supportedAfterRewrite]);
      assert.ok(result.retrieval.every(passage => passage.id.startsWith('lungshan-guanyin-100-003')));
      assert.ok(!JSON.stringify(result).includes('private test question'));
      assert.ok(!JSON.stringify(result.agentic).includes(rewritten));
      const queryCalls = calls.filter(call => call.url.endsWith('/embeddings') && typeof call.body.input === 'string');
      assert.equal(queryCalls.length, 2);
      assert.ok(queryCalls[1].body.input.includes(rewritten));
      assert.equal(calls.filter(call => call.body.response_format?.json_schema?.name === 'rewrite_query').length, 1);
      assert.equal(calls.filter(call => call.body.response_format?.json_schema?.name === 'fortune_reading').length, supportedAfterRewrite ? 1 : 0);
      assert.equal(db.prepare('SELECT reserved_cents FROM ai_budget').get().reserved_cents, 3);
    } finally {
      globalThis.fetch = originalFetch;
      db.close();
    }
  });
}

test('invalid evaluator evidence IDs halt the graph before any rewrite or generation', async () => {
  const { db, env } = withBudget();
  const originalFetch = globalThis.fetch;
  const names = [];
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    if (url.endsWith('/embeddings')) {
      const values = Array.isArray(body.input) ? body.input : [body.input];
      return Response.json({ data: values.map((_, index) => ({ index, embedding: [1, index + 1] })) });
    }
    names.push(body.response_format.json_schema.name);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({
      sufficient: true, missing: [], relevantIds: ['forged-other-lot'],
    }) } }] });
  };
  try {
    const response = await worker.fetch(post({ systemId: 'lungshan-guanyin-100', poemNumber: 4 }), env);
    assert.equal(response.status, 502);
    assert.equal((await response.json()).error, 'EVIDENCE_CHECK_UNAVAILABLE');
    assert.deepEqual(names, ['evaluate_evidence']);
    assert.equal(db.prepare('SELECT reserved_cents FROM ai_budget').get().reserved_cents, 3);
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
  }
});
