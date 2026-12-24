# Codex development prompts for Project ECHO

Use these prompts in order. Ask Codex to inspect the existing repository before editing. Commit or checkpoint after each milestone.

## Prompt 1 - Understand and verify the baseline

You are working in the Project ECHO repository. Read README.md, app.py and static/index.html. Explain the architecture and data flow. Run the app and identify bugs. Do not remove existing functionality. Add a small automated test suite for the health endpoint, initial 10 agents, pause/start controls, objective update and action validation. Keep all agent actions simulated and restricted.

## Prompt 2 - Improve the agent engine

Refactor the monolithic app.py into modules: core/database.py, core/orchestrator.py, core/safety.py, agents/definitions.py and agents/runner.py. Preserve the API contract and dashboard. Add typed schemas for every allowed action. Reject malformed, oversized or unknown action payloads. Add unit tests. Do not add arbitrary shell, filesystem or unrestricted network tools.

## Prompt 3 - Add individual and shared memory

Add per-agent memory records and shared workspace memory. Each memory must have an owner, timestamp, source, content and optional tags. Add retrieval by recent items and keyword matching. Agents should receive only a compact, relevant context window. Add deletion and export controls for the human operator. Never store API keys in the database.

## Prompt 4 - Improve collaboration

Add task claiming, task status transitions, dependencies and task completion reports. Agents may propose tasks, but the orchestrator validates and assigns them. Prevent duplicate task creation and infinite task loops. Add max-cycle, max-action and token/cost budget settings.

## Prompt 5 - Live dashboard updates

Replace polling with WebSockets or Server-Sent Events. Keep polling as a fallback. Add agent detail drawers, task board, filters and a timeline. Ensure all user-controlled text is escaped before rendering. Add responsive mobile layout and accessibility labels.

## Prompt 6 - Experiment laboratory

Create experiments with a name, hypothesis, configuration, start/end times and run ID. Record objective, model, prompt version, agent messages, actions, task outcomes, latency and approximate token usage. Add export to CSV/JSON. Add a comparison view for multiple runs. Do not claim consciousness or infer feelings from generated text.

## Prompt 7 - Supabase migration

Add Supabase/Postgres support using environment variables. Create SQL migrations for agents, messages, memories, tasks, projects, experiments and audit events. Use row-level security for multi-user deployment. Keep SQLite as a local development option. Never expose service-role keys in frontend code.

## Prompt 8 - Security review

Perform a threat model for prompt injection, malicious agent output, stored XSS, denial of service, API key leakage, unauthorized control actions and unsafe tool execution. Add authentication before public deployment, rate limiting, input validation, secure headers, secret scanning and audit logging. Do not add a tool that executes arbitrary agent-generated code.

## Prompt 9 - Production readiness

Add Docker health checks, structured logs, graceful shutdown, database backups, migrations, configuration validation and automated CI tests. Update README with deployment instructions and a rollback plan. Report all remaining limitations honestly.

## Prompt 10 - Research quality

Design controlled evaluations comparing (a) a single-agent baseline, (b) ten agents without shared messages and (c) ten agents with shared messages. Keep tasks and model settings comparable. Define metrics before running tests: task success, factuality, collaboration usefulness, latency, token use, cost and safety incidents. Provide reproducible experiment configuration and results export.
