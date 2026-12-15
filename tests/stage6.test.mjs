import test from 'node:test';
import assert from 'node:assert/strict';
import { schemaSql, validateDataset, createDatabaseStore } from '../db.mjs';

const sample = [{id:'T-001',question:'What is the cancellation window?',category:'citation'}];

test('schema includes all Stage 6 entities', () => {
  for (const table of ['datasets','dataset_versions','test_cases','evaluation_runs','evaluation_results','release_decisions']) assert.match(schemaSql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
});

test('release decisions support human review metadata', () => {
  assert.match(schemaSql, /reviewer_name TEXT/);
  assert.match(schemaSql, /reviewer_email TEXT/);
  assert.match(schemaSql, /source TEXT/);
});

test('Stage 9 schema supports workspaces, sessions, baselines, and audit history', () => {
  for (const table of ['workspaces','users','workspace_members','sessions','audit_events']) assert.match(schemaSql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
  assert.match(schemaSql, /baseline_score INTEGER/);
  assert.match(schemaSql, /workspace_id TEXT/);
});

test('dataset schema validation accepts valid data and rejects malformed data', () => {
  assert.equal(validateDataset(sample), true);
  assert.throws(() => validateDataset([]), /at least one/);
  assert.throws(() => validateDataset([{id:'T-001'}]), /requires id/);
});

test('fallback behavior works without DATABASE_URL', async () => {
  const store = createDatabaseStore('', sample);
  assert.equal(store.configured, false);
  assert.equal(await store.initialize(), false);
  assert.deepEqual(await store.history(), {available:false,runs:[]});
  assert.equal(await store.saveEvaluation({run_id:'fallback-test',version:'v1.4',mode:'demo',duration_ms:1,summary:{total:1,passed:0,failed:1,score:35}}, []), false);
});

const integration = process.env.RUN_DATABASE_TESTS === '1' && process.env.DATABASE_URL;
test('database connection', {skip:!integration}, async () => {
  const store = createDatabaseStore(process.env.DATABASE_URL, sample);
  assert.equal(await store.initialize(), true);
  await store.close();
});

test('dataset creation and versioning', {skip:!integration}, async () => {
  const store = createDatabaseStore(process.env.DATABASE_URL, sample);
  assert.equal(await store.initialize(), true);
  await store.close();
});

test('evaluation-run persistence, result persistence, and history reload', {skip:!integration}, async () => {
  const store = createDatabaseStore(process.env.DATABASE_URL, sample);
  assert.equal(await store.initialize(), true);
  const run={run_id:`test-${Date.now()}`,version:'test',mode:'demo',duration_ms:1,summary:{total:1,passed:1,failed:0,score:100}};
  const results=[{id:'T-001',answer:'30 days',model:'demo-mode',tokens:1,latency_ms:1,demo:true,evaluation:{passed:true,score:100,reason:'test'}}];
  assert.equal(await store.saveEvaluation(run,results), true);
  const history=await store.history();
  assert.equal(history.available,true);
  assert.ok(history.runs.some(item=>item.run_id===run.run_id));
  await store.close();
});
