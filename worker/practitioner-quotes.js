import verifiedSeed from '../data/practitioner-quotes.json';

// Fixed, reviewed public excerpts only. No request can supply rows or change their scope.
// Seed data stays outside schema migrations. Existing verification/withdrawal decisions win.
const seeded = new WeakMap();
const columns = Object.keys(verifiedSeed[0]);
async function seedQuotes(db) {
  if (!db) throw new Error('QUOTE_DATABASE_UNAVAILABLE');
  if (!seeded.has(db)) {
    const pending = db.batch(verifiedSeed.map(row => db.prepare(
      `INSERT OR IGNORE INTO practitioner_quotes (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    ).bind(...columns.map(column => row[column])))).then(results => {
      if (!results.every(result => result.success)) throw new Error('QUOTE_DATABASE_UNAVAILABLE');
    }).catch(error => { seeded.delete(db); throw error; });
    seeded.set(db, pending);
  }
  await seeded.get(db);
}

export async function readPractitionerQuotes(env, record) {
  try {
    await seedQuotes(env.DB);
    const result = await env.DB.prepare(`SELECT * FROM practitioner_quotes
      WHERE temple_id = ? AND system_id = ? AND poem_number = ?
      AND verification_status = 'primary_verified' ORDER BY id LIMIT 10`)
      .bind(record.temple_id, record.system_id, record.number).all();
    if (!result.success) throw new Error();
    return result.results;
  } catch { throw new Error('QUOTE_DATABASE_UNAVAILABLE'); }
}

export async function readQuoteCoverage(env) {
  try {
    await seedQuotes(env.DB);
    const result = await env.DB.prepare(`SELECT poem_number, COUNT(*) AS quote_count
      FROM practitioner_quotes WHERE temple_id = ? AND system_id = ?
      AND verification_status = 'primary_verified' GROUP BY poem_number ORDER BY poem_number`)
      .bind('bangka-lungshan-taipei', 'lungshan-guanyin-100').all();
    if (!result.success) throw new Error();
    return result.results;
  } catch { throw new Error('QUOTE_DATABASE_UNAVAILABLE'); }
}

export function quoteChunk(row, record) {
  return {
    id: row.id, recordId: record.id, kind: 'practitioner_quote',
    sourceKind: row.source_kind, author: row.author_zh,
    url: row.source_url, title: row.source_title,
    text: [
      'Verified Chinese practitioner quotation (exact authored words, not an interview unless sourceKind says so): ' + row.quote_zh,
      'Author: ' + row.author_zh + '. Role: ' + row.role_en,
      'Source kind: ' + row.source_kind + '. Lot: ' + row.poem_number,
      'Source: ' + row.source_title + ', printed p.' + row.printed_page + ', PDF page ' + row.pdf_page + ', ' + row.publication_month,
      'Context: ' + row.context_zh,
      'Editorial English translation (not the author’s words; bilingual review pending): ' + row.translation_en,
    ].join('\n'),
  };
}
