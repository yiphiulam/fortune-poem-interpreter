CREATE TABLE ai_budget (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  reserved_cents INTEGER NOT NULL CHECK (reserved_cents >= 0)
);
