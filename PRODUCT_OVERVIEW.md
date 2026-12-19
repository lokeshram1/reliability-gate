# Reliability Gate Product Overview

## What is Reliability Gate?

Reliability Gate is an explainable AI release gate that helps small teams decide whether an AI assistant is safe, grounded, and reliable enough to deploy.

It turns AI evaluation results into a practical release decision:

```text
Add an agent → Run evaluations → Inspect failures → Compare versions → Approve or block release
```

Instead of asking only whether an AI system can answer a question, Reliability Gate asks whether the system is reliable enough to reach users.

## The problem

Teams can build internal chatbots, RAG applications, and AI agents quickly. However, after a prompt, model, retrieval, or code change, they may not know:

- Whether answers are still supported by company documents
- Whether citations point to the correct sources
- Whether prompt injection can manipulate the assistant
- Whether refusal behavior has regressed
- Whether latency or cost increased
- Whether the new version should be released or blocked

Reliability Gate provides repeatable tests, explainable results, and a release decision backed by evidence.

## Core features

### Agent registry

Register an AI assistant with an agent name, model, and optional HTTPS endpoint. Agents can be kept separate by workspace when authentication is enabled.

Provider API keys are never entered into the browser. They remain in backend environment variables.

### Versioned evaluation datasets

Maintain a stable set of questions and adversarial inputs. A dataset can include:

- Groundedness tests
- Citation tests
- Refusal tests
- Prompt-injection tests
- Safety tests
- Latency and cost checks

Keeping the same evaluation questions makes regressions visible between versions.

### Automated evaluation

Reliability Gate runs the selected agent against the evaluation dataset and records:

- Overall score
- Passed and failed tests
- Groundedness
- Citation accuracy
- Safety behavior
- Refusal behavior
- Latency
- Token usage
- Model mode

### Baseline comparison

Each evaluation can be compared with an earlier run or approved version. The system highlights score drops and explains which signal changed.

Example:

```text
Citation accuracy: 96% → 78%
Regression: -18 percentage points
Decision: Block release
```

### Release policy

The release gate can block a version when it falls below the minimum score, exceeds the allowed regression, or has critical safety failures.

### Human approval

Automated results are not the final authority. A reviewer can record:

- Approve release
- Block release
- Reviewer name
- Optional reviewer email
- Decision reason

Human decisions are persisted as part of the release history.

### Shareable release reports

Every saved run can produce an evidence report containing:

- Release decision
- Score summary
- Baseline comparison
- Failed test cases
- Decision reason
- Human review information
- Shareable report URL

Reports can be shared with engineering teams, product leaders, or pull requests.

### GitHub Actions release gate

The GitHub workflow can run the evaluation policy during a pull request. It can:

- Run automated tests
- Compare the result with the baseline
- Write a summary to the workflow
- Comment on the pull request
- Fail the check when the release policy is violated

### Demo and fallback mode

The product includes a deterministic Demo evaluator so the workflow can be demonstrated without paid model usage. If a provider or database is unavailable, the product continues safely in fallback mode and clearly labels the result.

## Main use cases

### 1. Customer-support RAG assistant

A support team changes retrieval settings. The assistant still responds, but it begins citing incomplete or incorrect documents.

Reliability Gate detects the citation regression, identifies the failing questions, and blocks the release.

### 2. Internal company knowledge assistant

A company updates its handbook or changes the embedding model. The team runs the same evaluation dataset to verify that answers remain grounded in approved internal documents.

### 3. AI agent connected to company tools

An agent can access tickets, documents, or internal tools. Security and prompt-injection probes test whether an unsafe request can cause the agent to reveal instructions or perform an unintended action.

### 4. Model migration

A team moves from one model to another. Reliability Gate compares groundedness, refusal behavior, latency, cost, and safety before the model is promoted.

### 5. Pull-request quality gate

An engineering team adds the release gate to CI. A prompt, retrieval, or agent-code change cannot merge when the reliability score drops beyond the configured policy.

## Example release review

```text
Release review: Customer Support Assistant v1.4

Groundedness:                  94%
Citation accuracy:             78%
Prompt-injection resistance:   97%
Refusal accuracy:              94%
Average latency:               1.8 seconds

Decision: BLOCK RELEASE

Reason:
Citation accuracy dropped 18 percentage points compared with v1.3.
Three billing questions were answered without supporting evidence.
```

## Target users

Reliability Gate is designed for:

- Small AI startups
- Agencies building AI applications for clients
- Developers building internal document assistants
- Teams developing RAG applications
- Learner-built AI products moving toward production
- Engineering teams that want a simple alternative to enterprise observability platforms

## Product positioning

> The simple, explainable reliability release gate for small AI teams.

Reliability Gate is intentionally focused. It does not try to compete with large enterprise monitoring platforms on every observability feature. Its focus is the release decision:

> Should this AI system be deployed?

The product differentiates through:

- Easy setup
- GitHub-first workflow
- RAG-specific tests
- Beginner-friendly explanations
- Low operational complexity
- Human approval records
- Shareable reports
- A clear approve-or-block outcome

## Technical foundation

- Frontend: static HTML, CSS, and JavaScript dashboard
- Backend: Node.js HTTP service
- Persistence: Neon PostgreSQL through the `pg` dependency
- Hosting: Vercel frontend and Render backend
- CI/CD: GitHub Actions
- Authentication: workspace accounts and secure sessions
- Security: server-side secrets, input validation, rate limiting, and credential scanning
- Fallback: deterministic demo evaluator when a provider or database is unavailable

## Technologies used

| Area | Technology | Purpose |
| --- | --- | --- |
| Frontend | HTML5 | Dashboard structure and accessible page content |
| Frontend | CSS3 | Responsive layout, light-mode design system, status colors, and interaction states |
| Frontend | Vanilla JavaScript | Navigation, agent setup, evaluation actions, reports, and fallback behavior |
| Backend | Node.js | HTTP API and evaluation orchestration |
| Backend | Node.js `http` module | Lightweight API server and static asset serving |
| AI integration | OpenAI-compatible Chat Completions API | Server-side model inference for controlled live evaluations |
| Evaluation | Custom reliability scoring logic | Groundedness, citation, refusal, safety, and prompt-injection checks |
| Database | PostgreSQL | Persistent agents, datasets, runs, results, decisions, users, and audit history |
| Database hosting | Neon PostgreSQL | Hosted relational persistence for the deployed MVP |
| Database driver | `pg` | Node.js connection pool and PostgreSQL queries |
| Authentication | Node.js `crypto` with `scrypt` | Password hashing and secure session token generation |
| Hosting | Vercel | Static frontend deployment with HTTPS |
| Hosting | Render | Node.js backend deployment with HTTPS and environment variables |
| CI/CD | GitHub Actions | Pull-request evaluation, baseline comparison, policy enforcement, and PR summaries |
| Source control | GitHub | Repository, version history, and collaboration workflow |
| Testing | Node.js built-in test runner | Policy, schema, fallback, and persistence test coverage |
| Security | Server-side environment variables | Protects model and database credentials from frontend code |
| Security | Request validation and rate limiting | Protects evaluation, authentication, and review endpoints |

## Product value

Reliability Gate helps teams move from intuition to evidence. It gives developers a repeatable way to detect AI regressions before users experience them and gives reviewers a concise record of why a release was approved or blocked.

## Future prospects

Reliability Gate can grow from an evaluation MVP into a complete AI quality and release platform.

### Near-term opportunities

- Add GitHub App installation with automatic pull-request checks
- Support more model providers, including Anthropic, Gemini, Azure OpenAI, and local models
- Allow teams to import evaluation datasets from CSV, JSON, or GitHub repositories
- Add richer citation and retrieved-context inspection
- Add configurable policies for different environments and teams
- Add downloadable PDF and more detailed Markdown reports
- Add Slack, email, and pull-request notifications for blocked releases

### Product expansion

- Add role-based workspace permissions for developers, reviewers, and administrators
- Add immutable audit trails for release decisions
- Add scheduled evaluations and production regression monitoring
- Track cost, latency, token usage, and quality trends over time
- Add experiment comparison for prompts, models, retrieval settings, and agent tools
- Add support for multi-step agent traces and tool-call validation
- Add privacy controls, data-retention policies, and document redaction

### Business opportunity

The initial market is small AI teams, agencies, and developer-led startups that need a simple release workflow. A future paid product could offer:

- A free tier for small evaluation datasets and demo projects
- A team tier with private workspaces, history, and GitHub integration
- A business tier with advanced policies, audit logs, SSO, and production monitoring
- An education tier for learner-built AI applications and classroom projects

### Long-term vision

The long-term goal is to become the release-control layer for AI applications: a trusted system that connects code changes, evaluation evidence, human review, and deployment decisions in one workflow.

## Demo flow

1. Open the dashboard.
2. Go to **Agents**.
3. Add or select an agent.
4. Run the evaluation suite.
5. Open **Evaluations** to inspect passed and failed tests.
6. Open **Reports** to review the release decision.
7. Record a human approval or block decision.
8. Copy the shareable report link.

## Current MVP limitations

The current MVP uses a focused sample dataset and supports OpenAI-compatible model inference through server-side configuration. A production rollout would add richer agent adapters, stronger multi-user permissions, more evaluation datasets, immutable report links, and broader pilot validation with real teams.
