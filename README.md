# Reliability Gate

> An explainable AI release gate that helps small teams decide whether their assistant is safe, grounded, and reliable enough to deploy.

Reliability Gate is a dependency-free frontend MVP for that release-decision workflow, designed for small teams and learner-builders shipping RAG apps, support bots, and tool-using agents.

## Prototype capabilities

- Approve or block an assistant version with an explainable decision.
- Compare v1.4 against approved v1.3.
- Track groundedness, citation accuracy, prompt-injection resistance, refusal accuracy, and latency.
- Review a versioned evaluation dataset with adversarial cases.
- Run a simulated repeatable evaluation.
- Persist evaluation runs and test results in Neon PostgreSQL when configured.
- Store versioned evaluation datasets and expose a read-only evaluation history API.
- Run a GitHub Actions release gate on pull requests.
- Compare results against an approved baseline and fail policy violations.
- Write a summarized result to the workflow and pull request.
- Record a human approval or block decision with reviewer and reason.
- Generate a shareable report URL backed by persisted run evidence.
- Export a shareable release report.
- Edit the minimum-score gate policy.

## Run locally

```bash
npm start
```

Open http://localhost:4173.

The evaluator calls the public Render API configured in `config.js`. It first checks `/api/health`, then calls `/api/evaluate`. If the backend is unavailable, the dashboard automatically falls back to demo mode. To call a real OpenAI-compatible model, set `MODEL_API_KEY`, and optionally `MODEL_BASE_URL` and `MODEL_NAME`, on Render. Keys are read only on the server and are never committed or sent to the browser.

### Controlled live model

The first live provider is OpenAI using `gpt-4o-mini`. Configure `MODEL_API_KEY` and `MODEL_NAME=gpt-4o-mini` only in Render environment variables. The backend response exposes evaluation metadata, never the API key.

### Neon persistence

The Render backend optionally persists `evaluation_runs`, `evaluation_results`, `datasets`, `dataset_versions`, `test_cases`, and `release_decisions` in Neon PostgreSQL. Set `DATABASE_URL` only in Render environment variables. The service runs the idempotent schema in `migrations/001_initial.sql` during startup and seeds dataset version `v3`. If Neon is unavailable, evaluations continue in safe fallback mode and return `persistence: "fallback"`; no credentials are sent to the frontend.

The read-only `GET /api/history` endpoint returns the latest saved runs, or `{ "available": false, "runs": [] }` when the database is not configured or temporarily unavailable.

Human review is available through `POST /api/runs/:run_id/decision` with a reviewer name, optional email, decision, and reason. `GET /api/reports/:run_id` returns the persisted run, test results, latest decision, and a shareable report URL. Demo mode keeps the report UI available when persistence is unavailable.

#### Setup and deployment

1. Create a Neon project and copy its pooled connection string privately.
2. Add `DATABASE_URL` to Render's Environment settings. Do not put it in `.env`, GitHub, Vercel, frontend JavaScript, logs, or API responses.
3. Redeploy the Render service. Startup performs safe, idempotent schema initialization and validates the `v3` dataset before saving it.
4. Verify `GET /api/health` reports `database: "ready"`, then run an evaluation and verify `GET /api/history` reports `available: true`.

For local fallback testing, leave `DATABASE_URL` unset. For database integration tests, set it in the local process only and run `RUN_DATABASE_TESTS=1 npm test`; these tests are skipped by default when no database is configured. The normal test suite is `npm test`, and syntax validation is `npm run check`.

### GitHub CI/CD release gate

The `.github/workflows/reliability-gate.yml` workflow runs on pull requests targeting `main` and can also be started manually. It runs `npm test`, calls the deployed evaluator, compares the result with `reliability-baseline.json`, writes a step summary, and posts or updates a concise PR comment. The default policy blocks when the score is below 90% or drops by more than 5 points. Configure `RELIABILITY_API_URL`, `RELIABILITY_MIN_SCORE`, and `RELIABILITY_MAX_REGRESSION` in the workflow if a different deployment or policy is needed.

If Render or the evaluator is unavailable, the CI script uses the deterministic demo evaluator and still applies the release policy. The summary links to the persisted `/api/history` endpoint when available.

### Stage 9 production hardening

Hosted deployments support optional workspace accounts through `POST /api/auth/register` and `POST /api/auth/login`. Passwords are salted and hashed with Node's built-in `scrypt`; session tokens are stored only as HTTP-only cookies or bearer tokens and are never returned in reports. Authenticated runs, reports, reviews, and audit events are scoped to the user's workspace. Anonymous access remains available for the public demo and uses the demo workspace.

The backend applies request-size validation and in-memory rate limits for general requests, evaluations, and review attempts. For a multi-instance production rollout, replace the in-memory limiter with a shared Redis or provider-native limiter. `GET /api/audit` exposes the current workspace's recent review and evaluation audit trail. `GET /api/reports/:run_id?format=markdown` exports a Markdown evidence report; the dashboard's Download report button uses this endpoint.

Security checks include secret-pattern scanning in CI, no client-side provider or database credentials, server-only model access, no-store API responses, workspace ownership checks on run/report access, and validation of authentication and review inputs. Use `FRONTEND_URL` on Render to restrict CORS to the deployed Vercel origin; leave it unset only for the intentionally open demo configuration.

For the Vercel frontend deployment, `vercel.json` explicitly serves the dashboard assets as static files. The Node evaluation server is reserved for the later Render backend deployment.

## Backend deployment

`render.yaml` defines the Node backend as a small web service with `/api/health` as its health check. After deployment, set the Vercel frontend's evaluation endpoint to the Render service URL when the backend is ready.

## Demo flow

1. Open **Overview** to see the v1.4 release decision.
2. Select **Evaluations** and run the simulated 24-test suite.
3. Inspect the citation regressions and compare them with v1.3.
4. Open **Dataset** to review RAG and adversarial questions.
5. Open **Reports** and download the evidence summary.

## Repository structure

```text
index.html                         Dashboard and product experience
styles.css                         Responsive visual system
app.js                             Demo data and interactions
.github/workflows/reliability-gate.yml  CI entry point
```

## Production roadmap

1. Replace the deterministic demo runner with OpenAI, Anthropic, Gemini, or Ollama adapters.
2. Add workspace authentication and approval records around the persisted Postgres runs.
3. Add a GitHub App for repository installation and protected-branch administration.
4. Attach retrieved chunks, citations, prompts, model, tokens, latency, and cost to every test.
5. Add workspace authentication and signed immutable report URLs.

## Why it fits NextWork

The interface is visual, explainable, and hands-on: a learner can see a signal, inspect a failed test, understand the release decision, and extend the prototype into a real GitHub/LLM workflow.
