CREATE TABLE translation_references (
  id TEXT PRIMARY KEY,
  temple_id TEXT NOT NULL,
  system_id TEXT NOT NULL,
  poem_number INTEGER NOT NULL CHECK (poem_number BETWEEN 1 AND 100),
  publisher TEXT NOT NULL,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('independent_translation', 'monastery_translation', 'academic_translation_note')),
  source_title TEXT NOT NULL,
  source_url TEXT NOT NULL,
  chinese_source_url TEXT NOT NULL,
  source_original_json TEXT NOT NULL,
  aligned_original_json TEXT NOT NULL,
  match_status TEXT NOT NULL CHECK (match_status IN ('exact', 'orthographic')),
  allusion_status TEXT NOT NULL CHECK (allusion_status IN ('heading_matches_story_unverified', 'heading_differs', 'not_imported')),
  excerpt_en TEXT NOT NULL CHECK (length(excerpt_en) BETWEEN 1 AND 300),
  excerpt_scope TEXT NOT NULL,
  note_zh TEXT NOT NULL,
  note_en TEXT NOT NULL,
  language_review TEXT NOT NULL,
  verified_at TEXT NOT NULL,
  source_sha256 TEXT NOT NULL,
  verification_status TEXT NOT NULL CHECK (verification_status IN ('active', 'pending', 'withdrawn'))
);
CREATE INDEX translation_references_scope ON translation_references (temple_id, system_id, poem_number, verification_status);
