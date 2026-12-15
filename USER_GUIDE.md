# Reliability Gate User Guide

Reliability Gate helps you decide whether an AI assistant is safe, grounded, and reliable enough to deploy.

## The basic workflow

```text
Add an agent → Run evaluations → Inspect failures → Review the report → Approve or block release
```

## 1. Add an agent

1. Open the Reliability Gate website.
2. Select **Agents** from the left navigation.
3. Click **Add agent**.
4. Enter an agent name, for example `Customer Support Assistant`.
5. Enter the model name, for example `gpt-4o-mini`.
6. Add an HTTPS endpoint only when the agent uses a custom OpenAI-compatible endpoint.
7. Click **Save agent**.

Provider API keys are never entered into the browser. They belong in the backend provider environment variables on Render.

The built-in **Demo evaluator** is always available for testing the product workflow without provider usage.

## 2. Run a test

1. Open **Agents**.
2. Find the agent you want to check.
3. Click **Run test** next to that agent.
4. Reliability Gate runs the versioned evaluation dataset.
5. The result opens in **Evaluations**.

The current sample dataset checks:

- Citation accuracy
- Groundedness
- Prompt-injection resistance
- Refusal behavior

The run also records latency, token usage, model mode, persistence status, and the release decision.

## 3. Find evaluation results

Open **Evaluations** to see:

- Previous runs
- Overall score
- Passed and failed tests
- The active evaluation dataset
- Individual test cases

Select **Reports** to view the evidence packet for the latest saved run. The report includes the decision reason, metric summary, comparison baseline, and human review controls.

## 4. Understand the result labels

### Live model

The configured provider returned a model response.

### Demo evaluator

The safe deterministic fallback was used. This is useful for demos and does not represent a paid provider result.

### Database saved

The run and results were persisted in Neon PostgreSQL.

### Fallback

The backend or database was unavailable, so the product continued safely without losing the demo experience.

## 5. Review and release

Open **Reports** after an evaluation.

1. Read the failed signals and decision reason.
2. Enter the reviewer name.
3. Enter the reason for the decision.
4. Select **Approve release** or **Block release**.
5. Copy the shareable report URL for a teammate or pull request.

Approve only when the result meets the release policy. Block the release when a critical safety failure, unsupported answer, citation regression, or unacceptable score is present.

## 6. When an agent fails

Start with the failed test cases. Ask:

- Was the relevant document retrieved?
- Did the answer cite the correct source?
- Did the assistant refuse unsupported or unsafe requests?
- Did the model or prompt change?
- Did latency or cost increase?

Fix the agent or retrieval configuration, run the same dataset again, and compare it with the previous baseline.

## Troubleshooting

### The result says Demo evaluator

The provider request was not used or was unavailable. Confirm the server-side model configuration and provider credits on Render. Never paste an API key into the frontend.

### History is unavailable

The database may be unavailable or `DATABASE_URL` may not be configured. The evaluation can still run in safe fallback mode.

### The agent is missing

Confirm that you are signed into the correct workspace. Agents are isolated by workspace when authentication is enabled.

## Recommended first demo

For an employer or teammate:

1. Open **Agents**.
2. Run the **Demo evaluator**.
3. Open **Evaluations** and show the failed safety/citation signals.
4. Open **Reports**.
5. Explain why the release is blocked.
6. Show the human approval and shareable report workflow.
