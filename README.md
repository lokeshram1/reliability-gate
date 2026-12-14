# Reliability Gate

> An explainable AI release gate that helps small teams decide whether their assistant is safe, grounded, and reliable enough to deploy.

Reliability Gate is a dependency-free frontend MVP for that release-decision workflow, designed for small teams and learner-builders shipping RAG apps, support bots, and tool-using agents.

## Prototype capabilities

- Approve or block an assistant version with an explainable decision.
- Compare v1.4 against approved v1.3.
- Track groundedness, citation accuracy, prompt-injection resistance, refusal accuracy, and latency.
- Review a versioned evaluation dataset with adversarial cases.
- Run a simulated repeatable evaluation.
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
2. Store datasets, runs, and approvals in Postgres with workspace auth.
3. Add a GitHub App and CI command that exits non-zero when the gate blocks deployment.
4. Attach retrieved chunks, citations, prompts, model, tokens, latency, and cost to every test.
5. Add human approval records and immutable report URLs.

## Why it fits NextWork

The interface is visual, explainable, and hands-on: a learner can see a signal, inspect a failed test, understand the release decision, and extend the prototype into a real GitHub/LLM workflow.
