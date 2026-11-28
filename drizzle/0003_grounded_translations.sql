CREATE TABLE grounded_translations (
  id TEXT PRIMARY KEY,
  poem_number INTEGER NOT NULL CHECK (poem_number BETWEEN 1 AND 100),
  anchor_hash TEXT NOT NULL,
  pipeline_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('building','draft','rejected','failed','budget_blocked')),
  payload_json TEXT,
  evaluation_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  human_review TEXT NOT NULL DEFAULT 'pending' CHECK (human_review IN ('pending','approved','changes_requested'))
  ,attempts INTEGER NOT NULL DEFAULT 1 CHECK (attempts BETWEEN 1 AND 2)
);
CREATE INDEX grounded_poem ON grounded_translations(poem_number, anchor_hash);
CREATE TABLE translation_feedback (
  id TEXT PRIMARY KEY,
  translation_id TEXT NOT NULL,
  poem_number INTEGER NOT NULL CHECK (poem_number BETWEEN 1 AND 100),
  category TEXT NOT NULL CHECK (category IN ('unclear','meaning','allusion','tone','terminology')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(translation_id, category)
);
