import pg from 'pg';

const { Pool } = pg;

export const schemaSql = `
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
`;

export function validateDataset(dataset) {
  if (!Array.isArray(dataset) || dataset.length === 0) throw new Error('Dataset must contain at least one test case');
  for (const item of dataset) {
    if (!item || typeof item.id !== 'string' || typeof item.question !== 'string' || typeof item.category !== 'string') {
      throw new Error('Each test case requires id, question, and category');
    }
  }
  return true;
}

export function createDatabaseStore(connectionString, dataset) {
  validateDataset(dataset);
  const configured = Boolean(connectionString);
  const pool = configured ? new Pool({connectionString, ssl:{rejectUnauthorized:false}, max:3, connectionTimeoutMillis:5000}) : null;
  let ready = false;
  let initPromise;

  async function initialize() {
    if (!pool) return false;
    if (initPromise) return initPromise;
    initPromise = (async () => {
      try {
        await pool.query(schemaSql);
        await pool.query('INSERT INTO datasets (dataset_id,name) VALUES ($1,$2) ON CONFLICT (dataset_id) DO NOTHING', ['reliability-gate', 'Reliability Gate evaluations']);
        await pool.query('INSERT INTO dataset_versions (dataset_version_id,dataset_id,version,tests) VALUES ($1,$2,$3,$4::jsonb) ON CONFLICT (dataset_version_id) DO UPDATE SET tests=EXCLUDED.tests', ['reliability-gate-v3', 'reliability-gate', 'v3', JSON.stringify(dataset)]);
        for (const item of dataset) await pool.query('INSERT INTO test_cases (case_id,dataset_version_id,question,category) VALUES ($1,$2,$3,$4) ON CONFLICT (case_id) DO UPDATE SET question=EXCLUDED.question,category=EXCLUDED.category', [item.id, 'reliability-gate-v3', item.question, item.category]);
        ready = true;
      } catch (error) {
        console.error(`Database initialization failed (${error.code || 'connection-error'})`);
      }
      return ready;
    })();
    return initPromise;
  }

  async function saveEvaluation(run, results) {
    if (!(await initialize()) || !pool) return false;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('INSERT INTO evaluation_runs (run_id,version,dataset_version_id,mode,duration_ms,total,passed,failed,score) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [run.run_id,run.version,'reliability-gate-v3',run.mode,run.duration_ms,run.summary.total,run.summary.passed,run.summary.failed,run.summary.score]);
      for (const item of results) await client.query('INSERT INTO evaluation_results (run_id,case_id,answer,model,tokens,latency_ms,demo,passed,score,reason) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [run.run_id,item.id,item.answer,item.model,item.tokens,item.latency_ms,item.demo,item.evaluation.passed,item.evaluation.score,item.evaluation.reason]);
      await client.query('INSERT INTO release_decisions (run_id,decision,reason,source) VALUES ($1,$2,$3,$4)', [run.run_id,run.summary.failed ? 'blocked' : 'approved',run.summary.failed ? 'One or more reliability tests failed.' : 'All reliability tests passed.','automated']);
      await client.query('COMMIT');
      return true;
    } catch (error) {
      await client.query('ROLLBACK');
      console.error(`Database save failed (${error.code || 'query-error'})`);
      return false;
    } finally { client.release(); }
  }

  async function history() {
    if (!(await initialize()) || !pool) return {available:false,runs:[]};
    try {
      const result = await pool.query('SELECT run_id,version,mode,duration_ms,total,passed,failed,score,created_at FROM evaluation_runs ORDER BY created_at DESC LIMIT 25');
      return {available:true,runs:result.rows};
    } catch (error) { console.error(`Database history failed (${error.code || 'query-error'})`); return {available:false,runs:[]}; }
  }

  async function report(runId) {
    if (!(await initialize()) || !pool) return null;
    const runResult = await pool.query(`SELECT r.run_id,r.version,r.mode,r.duration_ms,r.total,r.passed,r.failed,r.score,r.created_at,
      d.decision,d.reason AS decision_reason,d.source,d.reviewer_name,d.reviewer_email,d.created_at AS decision_at
      FROM evaluation_runs r LEFT JOIN LATERAL (SELECT * FROM release_decisions WHERE run_id=r.run_id ORDER BY created_at DESC LIMIT 1) d ON true WHERE r.run_id=$1`, [runId]);
    if (!runResult.rows[0]) return null;
    const resultRows = await pool.query(`SELECT er.case_id,tc.question,tc.category,er.answer,er.model,er.tokens,er.latency_ms,er.demo,er.passed,er.score,er.reason FROM evaluation_results er JOIN test_cases tc ON tc.case_id=er.case_id WHERE er.run_id=$1 ORDER BY er.result_id`, [runId]);
    return {run:runResult.rows[0],results:resultRows.rows};
  }

  async function reviewDecision(runId, input) {
    if (!(await initialize()) || !pool) return null;
    if (!['approved','blocked'].includes(input.decision)) throw new Error('Decision must be approved or blocked');
    if (!input.reviewer_name || !input.reason) throw new Error('Reviewer name and reason are required');
    await pool.query('INSERT INTO release_decisions (run_id,decision,reason,source,reviewer_name,reviewer_email) VALUES ($1,$2,$3,$4,$5,$6)', [runId,input.decision,input.reason,'human',input.reviewer_name,input.reviewer_email||null]);
    return report(runId);
  }

  return {configured, initialize, saveEvaluation, history, report, reviewDecision, close:()=>pool?.end()};
}
