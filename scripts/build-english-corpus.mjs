// Uses the production Worker's fixed-source endpoint, never a local API key or unmetered API call.
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const site = new URL(process.argv[2]);
if (site.protocol !== 'https:') throw new Error('Use an HTTPS Site URL');
const output = resolve(process.argv[3] || 'output/grounded-english');
await mkdir(output, { recursive: true });
const results = [];
const records = (await (await fetch(new URL('/api/catalog', site))).json()).records;
let cursor = 0;
async function run() {
  while (cursor < records.length) {
    const record = records[cursor++];
    let value;
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await fetch(new URL('/api/grounded-translation', site), {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ poemNumber: record.number }), signal: AbortSignal.timeout(90000),
      });
      value = await response.json();
      if (!response.ok) { value = { poem_number: record.number, status: 'failed', error: value.error }; break; }
      if (value.status !== 'rejected') break;
    }
    results.push({ number: record.number, ...value });
    await writeFile(resolve(output, 'batch-results.json'), JSON.stringify(results.sort((a,b) => a.number - b.number), null, 2));
    console.log(JSON.stringify({ poem: record.number, status: value.status, issues: value.evaluation?.issues || [] }));
    if (value.status === 'budget_blocked') throw new Error('Shared US$9.20 reservation cap reached; stopped.');
  }
}
// Two fixed-source jobs at once. Each source/version can reserve at most twice, three cents each.
await Promise.all([run(), run()]);
await writeFile(resolve(output, 'batch-results.json'), JSON.stringify(results.sort((a,b) => a.number - b.number), null, 2));
const csv = await fetch(new URL('/api/grounded-translations.csv', site));
if (!csv.ok) throw new Error('CSV download failed');
await writeFile(resolve(output, 'lungshan_grounded_english_utf8.csv'), Buffer.from(await csv.arrayBuffer()));
const priority = records.map(r => ({ number: r.number, grade: r.fortune_level,
  reason: r.fortune_level === '下下' ? 'Cautionary grade: review tone and direction' : r.verification.evidence_tier !== 'official_journal' ? 'Secondary Chinese source and allusion require checking' : 'Official-verse spot check',
  human_review: 'pending',
})).sort((a,b) => (b.grade === '下下') - (a.grade === '下下') || a.number - b.number).slice(0,15);
await writeFile(resolve(output, 'human-review-15.json'), JSON.stringify(priority, null, 2));
console.log(JSON.stringify({ completed: results.length, drafts: results.filter(r => r.status === 'draft').length, output }));
