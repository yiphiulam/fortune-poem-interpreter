import seed from '../data/translation-references.json';
import audit from '../data/english-translation-audit.json';

const seeded = new WeakMap();
const columns = Object.keys(seed[0]);
// Only glyph conversions documented in the two admitted primary references.
const glyphs = { 鸾:'鸞', 凤:'鳳', 压:'壓', 时:'時', 应:'應', 轻:'輕', 云:'雲', 霁:'霽', 旧:'舊', 还:'還', 脱:'脫', 却:'卻', 碍:'礙' };
const normalize = value => value.normalize('NFKC').replace(/[\s，。、；：！？,.!?;:]/g, '');
const convert = value => [...normalize(value)].map(char => glyphs[char] || char).join('');

export function referenceMatches(row, record) {
  try {
    const source = JSON.parse(row.source_original_json);
    const aligned = JSON.parse(row.aligned_original_json);
    if (row.temple_id !== record.temple_id || row.system_id !== record.system_id || row.poem_number !== record.number ||
        row.verification_status !== 'active' || !Array.isArray(source) || source.length !== 4 ||
        !Array.isArray(aligned) || aligned.length !== 4 || !source.every(line => typeof line === 'string') ||
        row.excerpt_en.trim().split(/\s+/).length > 25) return false;
    return source.every((line, index) =>
      (row.match_status === 'exact' ? normalize(line) : convert(line)) === normalize(record.original_zh[index]) &&
      aligned[index] === record.original_zh[index]);
  } catch { return false; }
}

async function seedReferences(db) {
  if (!db) throw new Error('TRANSLATION_DATABASE_UNAVAILABLE');
  if (!seeded.has(db)) {
    const pending = (async () => {
      // Fixed reviewed excerpts only, outside migrations. Preserve later withdrawals.
      for (let offset = 0; offset < seed.length; offset += 40) {
        const result = await db.batch(seed.slice(offset, offset + 40).map(row => db.prepare(
          `INSERT OR IGNORE INTO translation_references (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
        ).bind(...columns.map(column => row[column]))));
        if (!result.every(item => item.success)) throw new Error();
      }
    })().catch(error => { seeded.delete(db); throw error; });
    seeded.set(db, pending);
  }
  await seeded.get(db);
}

export async function readTranslationReferences(env, record) {
  try {
    await seedReferences(env.DB);
    const result = await env.DB.prepare(`SELECT * FROM translation_references
      WHERE temple_id = ? AND system_id = ? AND poem_number = ? AND verification_status = 'active'
      ORDER BY source_kind, id LIMIT 10`).bind(record.temple_id, record.system_id, record.number).all();
    if (!result.success) throw new Error();
    return result.results.filter(row => referenceMatches(row, record));
  } catch { throw new Error('TRANSLATION_DATABASE_UNAVAILABLE'); }
}

export const translationAudit = audit;

export function translationChunk(row, record) {
  return {
    id: row.id, recordId: record.id, kind: 'translation_reference', sourceKind: row.source_kind,
    url: row.source_url, title: row.source_title,
    text: [
      'Source-aligned English reference, not a certified full-poem translation.',
      'Publisher: ' + row.publisher + '. Source kind: ' + row.source_kind,
      'Chinese four-line alignment: ' + row.match_status + '. Selected lot: ' + row.poem_number,
      'Scope: ' + row.excerpt_scope,
      'English short excerpt: ' + row.excerpt_en,
      'Source limitations and context: ' + row.note_en,
      'Review status: ' + row.language_review + '. Allusion status: ' + row.allusion_status,
      'Do not extrapolate this excerpt to other lines, historical stories, grades or future outcomes.',
    ].join('\n'),
  };
}
