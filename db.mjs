import pg from 'pg';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const { Pool } = pg;

export const schemaSql = `
CREATE TABLE IF NOT EXISTS workspaces (
  workspace_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS workspace_members (
  workspace_id TEXT NOT NULL REFERENCES workspaces(workspace_id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'owner',
  PRIMARY KEY (workspace_id, user_id)
);
CREATE TABLE IF NOT EXISTS sessions (
  session_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(workspace_id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS agents (
  agent_id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(workspace_id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  base_url TEXT,
  model TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS datasets (
  dataset_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE datasets ADD COLUMN IF NOT EXISTS workspace_id TEXT REFERENCES workspaces(workspace_id);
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
ALTER TABLE evaluation_runs ADD COLUMN IF NOT EXISTS workspace_id TEXT REFERENCES workspaces(workspace_id);
ALTER TABLE evaluation_runs ADD COLUMN IF NOT EXISTS baseline_score INTEGER;
ALTER TABLE evaluation_runs ADD COLUMN IF NOT EXISTS baseline_version TEXT;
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
CREATE TABLE IF NOT EXISTS audit_events (
  audit_id BIGSERIAL PRIMARY KEY,
  workspace_id TEXT REFERENCES workspaces(workspace_id),
  user_id TEXT REFERENCES users(user_id),
  action TEXT NOT NULL,
  entity_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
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
  const defaultWorkspace = 'workspace-demo';

  async function initialize() {
    if (!pool) return false;
    if (initPromise) return initPromise;
    initPromise = (async () => {
      try {
        await pool.query(schemaSql);
        await pool.query('INSERT INTO workspaces (workspace_id,name) VALUES ($1,$2) ON CONFLICT (workspace_id) DO NOTHING', [defaultWorkspace, 'NextWork demo']);
        await pool.query('INSERT INTO datasets (dataset_id,name,workspace_id) VALUES ($1,$2,$3) ON CONFLICT (dataset_id) DO NOTHING', ['reliability-gate', 'Reliability Gate evaluations', defaultWorkspace]);
        await pool.query('INSERT INTO dataset_versions (dataset_version_id,dataset_id,version,tests) VALUES ($1,$2,$3,$4::jsonb) ON CONFLICT (dataset_version_id) DO UPDATE SET tests=EXCLUDED.tests', ['reliability-gate-v3', 'reliability-gate', 'v3', JSON.stringify(dataset)]);
        for (const item of dataset) await pool.query('INSERT INTO test_cases (case_id,dataset_version_id,question,category) VALUES ($1,$2,$3,$4) ON CONFLICT (case_id) DO UPDATE SET question=EXCLUDED.question,category=EXCLUDED.category', [item.id, 'reliability-gate-v3', item.question, item.category]);
        await pool.query('UPDATE datasets SET workspace_id=$1 WHERE workspace_id IS NULL', [defaultWorkspace]);
        await pool.query('UPDATE evaluation_runs SET workspace_id=$1 WHERE workspace_id IS NULL', [defaultWorkspace]);
        ready = true;
      } catch (error) {
        console.error(`Database initialization failed (${error.code || 'connection-error'})`);
      }
      return ready;
    })();
    return initPromise;
  }

  function hashPassword(password) { const salt = randomBytes(16).toString('hex'); return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`; }
  function verifyPassword(password, stored) { const [salt, key] = String(stored).split(':'); if (!salt || !key) return false; const actual = scryptSync(password, salt, 64); const expected = Buffer.from(key, 'hex'); return expected.length === actual.length && timingSafeEqual(actual, expected); }
  const safeUser = row => row && ({user_id:row.user_id,email:row.email,display_name:row.display_name,workspace_id:row.workspace_id});
  async function createSession(userId, workspaceId) { const sessionId=randomBytes(32).toString('hex'); await pool.query("INSERT INTO sessions (session_id,user_id,workspace_id,expires_at) VALUES ($1,$2,$3,NOW()+INTERVAL '7 days')",[sessionId,userId,workspaceId]); const result=await pool.query('SELECT u.user_id,u.email,u.display_name,$2 AS workspace_id FROM users u WHERE u.user_id=$1',[userId,workspaceId]); return {token:sessionId,user:safeUser(result.rows[0])}; }
  async function register(input) {
    if (!(await initialize()) || !pool) return null;
    const email=String(input.email||'').trim().toLowerCase(), password=String(input.password||''), name=String(input.display_name||'').trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('A valid email is required'); if (password.length<10) throw new Error('Password must be at least 10 characters'); if (!name||name.length>80) throw new Error('Display name is required');
    const userId=`user-${createHash('sha256').update(email).digest('hex').slice(0,16)}`, workspaceId=`ws-${createHash('sha256').update(`${email}:workspace`).digest('hex').slice(0,16)}`; const client=await pool.connect();
    try { await client.query('BEGIN'); await client.query('INSERT INTO users (user_id,email,password_hash,display_name) VALUES ($1,$2,$3,$4)',[userId,email,hashPassword(password),name]); await client.query('INSERT INTO workspaces (workspace_id,name) VALUES ($1,$2)',[workspaceId,`${name}'s workspace`]); await client.query('INSERT INTO workspace_members (workspace_id,user_id) VALUES ($1,$2)',[workspaceId,userId]); await client.query('COMMIT'); return createSession(userId,workspaceId); } catch(error) { await client.query('ROLLBACK'); if(error.code==='23505') throw new Error('An account with that email already exists'); throw error; } finally { client.release(); }
  }
  async function login(input) { if (!(await initialize()) || !pool) return null; const email=String(input.email||'').trim().toLowerCase(), password=String(input.password||''); const result=await pool.query('SELECT u.*,wm.workspace_id FROM users u JOIN workspace_members wm ON wm.user_id=u.user_id WHERE u.email=$1 LIMIT 1',[email]); const user=result.rows[0]; if(!user||!verifyPassword(password,user.password_hash)) throw new Error('Invalid email or password'); return createSession(user.user_id,user.workspace_id); }
  async function session(token) { if (!(await initialize()) || !pool || !token) return null; const result=await pool.query('SELECT u.user_id,u.email,u.display_name,s.workspace_id FROM sessions s JOIN users u ON u.user_id=s.user_id WHERE s.session_id=$1 AND s.expires_at>NOW()',[token]); return safeUser(result.rows[0]); }
  async function logout(token) { if(pool&&token) await pool.query('DELETE FROM sessions WHERE session_id=$1',[token]); }
  async function audit(workspaceId,userId,action,entityId,metadata={}) { if(pool&&(await initialize())) await pool.query('INSERT INTO audit_events (workspace_id,user_id,action,entity_id,metadata) VALUES ($1,$2,$3,$4,$5::jsonb)',[workspaceId,userId||null,action,entityId||null,JSON.stringify(metadata)]); }
  async function auditHistory(workspaceId=defaultWorkspace) { if(!(await initialize())||!pool) return []; const result=await pool.query('SELECT action,entity_id,metadata,created_at FROM audit_events WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT 50',[workspaceId]); return result.rows; }
  async function agents(workspaceId=defaultWorkspace) { const demo={agent_id:'demo-agent',name:'Demo evaluator',base_url:null,model:'demo-mode'}; if(!(await initialize())||!pool) return {available:false,agents:[demo]}; const result=await pool.query('SELECT agent_id,name,base_url,model,created_at FROM agents WHERE workspace_id=$1 ORDER BY created_at DESC',[workspaceId]); return {available:true,agents:[demo,...result.rows]}; }
  async function createAgent(input,context={}) { if(!(await initialize())||!pool) return {agent_id:'demo-agent',name:String(input.name||'Demo evaluator'),base_url:null,model:'demo-mode'}; const name=String(input.name||'').trim(), baseUrl=input.base_url?String(input.base_url).trim():null, model=input.model?String(input.model).trim():null; if(!name||name.length>80) throw new Error('Agent name is required and must be under 80 characters'); if(baseUrl&&!/^https:\/\//i.test(baseUrl)) throw new Error('Agent endpoint must use HTTPS'); if(model&&model.length>120) throw new Error('Model name is too long'); const agent={agent_id:`agent-${randomBytes(8).toString('hex')}`,workspace_id:context.workspaceId||defaultWorkspace,name,base_url:baseUrl,model:model||'gpt-4o-mini'}; await pool.query('INSERT INTO agents (agent_id,workspace_id,name,base_url,model) VALUES ($1,$2,$3,$4,$5)',[agent.agent_id,agent.workspace_id,agent.name,agent.base_url,agent.model]); await audit(agent.workspace_id,context.userId,'agent.created',agent.agent_id,{name:agent.name,model:agent.model}); return agent; }
  async function getAgent(agentId,workspaceId=defaultWorkspace) { if(agentId==='demo-agent'||!(await initialize())||!pool) return {agent_id:'demo-agent',name:'Demo evaluator',base_url:null,model:'demo-mode'}; const result=await pool.query('SELECT agent_id,name,base_url,model FROM agents WHERE agent_id=$1 AND workspace_id=$2',[agentId,workspaceId]); return result.rows[0]||null; }

  async function saveEvaluation(run, results, context={}) {
    if (!(await initialize()) || !pool) return false;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const previous=await client.query('SELECT score,version FROM evaluation_runs WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT 1',[context.workspaceId||defaultWorkspace]);
      const baseline=previous.rows[0];
      await client.query('INSERT INTO evaluation_runs (run_id,version,dataset_version_id,workspace_id,mode,duration_ms,total,passed,failed,score,baseline_score,baseline_version) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)', [run.run_id,run.version,'reliability-gate-v3',context.workspaceId||defaultWorkspace,run.mode,run.duration_ms,run.summary.total,run.summary.passed,run.summary.failed,run.summary.score,baseline?.score||null,baseline?.version||null]);
      for (const item of results) await client.query('INSERT INTO evaluation_results (run_id,case_id,answer,model,tokens,latency_ms,demo,passed,score,reason) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [run.run_id,item.id,item.answer,item.model,item.tokens,item.latency_ms,item.demo,item.evaluation.passed,item.evaluation.score,item.evaluation.reason]);
      await client.query('INSERT INTO release_decisions (run_id,decision,reason,source) VALUES ($1,$2,$3,$4)', [run.run_id,run.summary.failed ? 'blocked' : 'approved',run.summary.failed ? 'One or more reliability tests failed.' : 'All reliability tests passed.','automated']);
      await client.query('COMMIT');
      await audit(context.workspaceId||defaultWorkspace,context.userId,'evaluation.created',run.run_id,{score:run.summary.score,baseline_score:baseline?.score||null});
      return true;
    } catch (error) {
      await client.query('ROLLBACK');
      console.error(`Database save failed (${error.code || 'query-error'})`);
      return false;
    } finally { client.release(); }
  }

  async function history(workspaceId=defaultWorkspace) {
    if (!(await initialize()) || !pool) return {available:false,runs:[]};
    try {
      const result = await pool.query('SELECT run_id,version,mode,duration_ms,total,passed,failed,score,baseline_score,baseline_version,created_at FROM evaluation_runs WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT 25',[workspaceId]);
      return {available:true,runs:result.rows};
    } catch (error) { console.error(`Database history failed (${error.code || 'query-error'})`); return {available:false,runs:[]}; }
  }

  async function report(runId,workspaceId=defaultWorkspace) {
    if (!(await initialize()) || !pool) return null;
    const runResult = await pool.query(`SELECT r.run_id,r.version,r.mode,r.duration_ms,r.total,r.passed,r.failed,r.score,r.created_at,
      d.decision,d.reason AS decision_reason,d.source,d.reviewer_name,d.reviewer_email,d.created_at AS decision_at
      FROM evaluation_runs r LEFT JOIN LATERAL (SELECT * FROM release_decisions WHERE run_id=r.run_id ORDER BY created_at DESC LIMIT 1) d ON true WHERE r.run_id=$1 AND r.workspace_id=$2`, [runId,workspaceId]);
    if (!runResult.rows[0]) return null;
    const resultRows = await pool.query(`SELECT er.case_id,tc.question,tc.category,er.answer,er.model,er.tokens,er.latency_ms,er.demo,er.passed,er.score,er.reason FROM evaluation_results er JOIN test_cases tc ON tc.case_id=er.case_id WHERE er.run_id=$1 ORDER BY er.result_id`, [runId]);
    return {run:runResult.rows[0],results:resultRows.rows,baseline:{score:runResult.rows[0].baseline_score,version:runResult.rows[0].baseline_version}};
  }

  async function reviewDecision(runId, input, context={}) {
    if (!(await initialize()) || !pool) return null;
    if (!['approved','blocked'].includes(input.decision)) throw new Error('Decision must be approved or blocked');
    if (!input.reviewer_name || !input.reason) throw new Error('Reviewer name and reason are required');
    await pool.query('INSERT INTO release_decisions (run_id,decision,reason,source,reviewer_name,reviewer_email) VALUES ($1,$2,$3,$4,$5,$6)', [runId,input.decision,input.reason,'human',input.reviewer_name,input.reviewer_email||null]);
    await audit(context.workspaceId||defaultWorkspace,context.userId,'release.reviewed',runId,{decision:input.decision,reviewer_name:input.reviewer_name});
    return report(runId,context.workspaceId||defaultWorkspace);
  }

  return {configured, initialize, saveEvaluation, history, report, reviewDecision, register, login, session, logout, auditHistory, agents, createAgent, getAgent, close:()=>pool?.end()};
}
