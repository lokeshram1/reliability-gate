CREATE TABLE IF NOT EXISTS datasets (
  dataset_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS dataset_versions (
  dataset_version_id TEXT PRIMARY KEY,
  dataset_id TEXT NOT NULL REFERENCES datasets(dataset_id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  tests JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(dataset_id, version)
);
CREATE TABLE IF NOT EXISTS test_cases (
  case_id TEXT PRIMARY KEY,
  dataset_version_id TEXT NOT NULL REFERENCES dataset_versions(dataset_version_id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  category TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS evaluation_runs (
  run_id TEXT PRIMARY KEY,
  version TEXT NOT NULL,
  dataset_version_id TEXT NOT NULL REFERENCES dataset_versions(dataset_version_id),
  mode TEXT NOT NULL CHECK (mode IN ('demo', 'live')),
  duration_ms INTEGER NOT NULL,
  total INTEGER NOT NULL,
  passed INTEGER NOT NULL,
  failed INTEGER NOT NULL,
  score INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS evaluation_results (
  result_id BIGSERIAL PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES evaluation_runs(run_id) ON DELETE CASCADE,
  case_id TEXT NOT NULL REFERENCES test_cases(case_id),
  answer TEXT NOT NULL,
  model TEXT NOT NULL,
  tokens INTEGER NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  demo BOOLEAN NOT NULL DEFAULT FALSE,
  passed BOOLEAN NOT NULL,
  score INTEGER NOT NULL,
  reason TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS release_decisions (
  decision_id BIGSERIAL PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES evaluation_runs(run_id) ON DELETE CASCADE,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'blocked')),
  reason TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'automated',
  reviewer_name TEXT,
  reviewer_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE release_decisions ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'automated';
ALTER TABLE release_decisions ADD COLUMN IF NOT EXISTS reviewer_name TEXT;
ALTER TABLE release_decisions ADD COLUMN IF NOT EXISTS reviewer_email TEXT;
CREATE INDEX IF NOT EXISTS evaluation_runs_created_at_idx ON evaluation_runs(created_at DESC);
CREATE INDEX IF NOT EXISTS evaluation_results_run_id_idx ON evaluation_results(run_id);
