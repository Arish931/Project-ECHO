# PROJECT ECHO

## Civilization interface

The new interface is a separate React and TypeScript frontend in `frontend/`. Phaser renders the pixel art world. FastAPI supplies agent profiles, recorded messages, activities and persistent positions over `/ws/world`. The original dashboard remains available when the frontend has not been built.

### Start on Windows

From PowerShell, run these commands in the project folder. Node.js and Python 3.12 are needed.

```powershell
Set-Location "$env:USERPROFILE\Documents\Codex\Project-ECHO"
Set-Location frontend
npm.cmd ci
npm.cmd run build
Set-Location ..
.\.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000
```

Open http://127.0.0.1:8000. If an older server is already running, stop it with Ctrl+C in its PowerShell window before starting this one. The built interface is served by FastAPI.

Choose Play to start the simulation and Pause to stop it. Use the speed buttons, drag the map to pan, scroll to zoom, and select a character or building to inspect it. The map controls include zoom, reset and selected agent paths. Use the sidebar to follow agents, view recorded history, browse contacts and observe or post messages.

World movement is calculated by the backend. The frontend interpolates positions for animation. World conversations are short scripted interactions recorded in the same message store and labelled as world interactions. The local demo uses preset plans. Optional Gemini planning uses the existing configuration and may consume API quota.

### Stage 2 agent behavior

Select an agent, open **Identity**, and choose **Edit profile** to change its name, role, responsibilities, personality, goal and skills. Changes are saved in the database. Agent roles guide their work and do not prevent them from asking other agents for help.

When you press **Play**, each agent makes an initial contribution and can request a colleague's review. Directed requests and replies appear in Live chat with their message links. Agents wait for new messages or a changed objective after their initial turns. Sending a message to a contact wakes that agent on the next cycle. Sending to everyone wakes the whole team. The local demo uses role based scripts and records replies once. Gemini can choose actions using each profile and recent messages when configured.

The world’s short social exchanges remain scripted and are labelled as world interactions. They do not trigger additional model calls.

### Stage 3 long-term memory

Select an agent and open **Memory**. **Personal** shows that agent’s saved memories. **Shared** shows workspace memories available to every agent. Search by title, content or tag, add a memory, delete a memory, or export the current view or all memories as JSON.

Agent notes and directed conversations are recorded for their participants. Broadcasts, proposed tasks and projects are shared. Scripted ambient world chatter is excluded. Existing notes and conversations are imported once on the first startup after upgrading. Agents retrieve a compact set of relevant personal and shared memories for each turn, ranked by keywords and recency. Gemini receives that context when configured. The local demo can answer explicit recall requests using saved memories.

Deleting a memory removes it from recall and exports. Original messages, notes and activity records remain in the project history. Deletions persist across restarts. The optional Supabase mirror includes memory records and deletion markers. Configured API keys and recognizable Google key strings are redacted from newly stored memory text.

After updating, rebuild the frontend and restart the server using the Windows commands above. No Gemini key is needed to use memory.

### Stage 4 task management

Open **Tasks** in the world toolbar or sidebar. Propose a task with a description, optional preferred agent and dependencies. The orchestrator assigns eligible tasks based on role and skills. A task becomes ready only after its dependencies complete. Agents claim ready tasks and submit a completion or failure report. The local demo simulates this work. The board supports filtering, cancellation and retrying failed tasks.

Duplicate titles are rejected after normalizing case and punctuation. Tasks with failed or cancelled dependencies are cancelled during scheduling. An agent gets at most six turns on an individual task before it fails. Reports are stored in shared memory.

Open **Tasks → Run budget** to view usage and configure maximum cycles, total actions, actions per cycle and tokens. A cycle counts when an agent takes a turn. Limits persist across restarts. Pause ECHO before editing limits or resetting usage. If a limit is reached, ECHO pauses and requires a budget update or reset before resuming.

For an estimated USD limit, enter the model’s current input and output prices per million tokens and a positive cost limit. The default cost limit is disabled. ECHO reserves a conservative estimate before a model request and reconciles it with returned token usage when available. Provider billing can differ from these estimates. Environment defaults apply when no saved budget exists.

### Stage 5 live dashboard

The dashboard uses WebSockets for live updates and automatically polls the snapshot endpoint every two seconds if the connection fails. The header shows **Live**, **Polling**, or **Offline**. WebSocket reconnection continues in the background.

Open **Timeline** to browse recorded events, filter by agent or event type, search, and load older entries. The **Tasks** board also filters by assigned agent and text. Select an agent and choose **Details** to open the detail drawer. Escape closes the drawer. The layout adapts to narrow screens.

The frontend renders user text as plain React text. Rebuild the frontend and restart FastAPI after updating the project.

### Stage 6 experiment laboratory

Pause the world and open **Experiments → New experiment**. Enter a name, hypothesis and objective, then choose single-agent, independent-agent or collaborative mode. Set rounds, seed, temperature and token limits. Save the draft and select **Start run**. Gemini mode can incur API charges. Local demo mode requires no key.

Each run stores a unique ID, timestamps, the configured model and prompt version, a snapshot of agent profiles, and its settings. Runs use isolated histories. Independent agents see their own earlier actions. Collaborative agents can also see shared run actions and messages addressed to them. Experiments do not change the live village or its tasks.

Open a saved run to inspect actions, messages, task outcomes, latency and token usage. Export JSON or CSV, or select two to four runs for comparison. **Repeat configuration** creates a draft with the original settings and profile snapshot. Seeded model requests may still vary across provider versions.

The laboratory also consumes the existing Tasks run budget. Configure token prices in **Tasks → Run budget** to estimate costs and enable a USD limit. Missing prices are shown as unpriced. Provider usage is recorded when available, with conservative estimates otherwise. Runs stop at limits and interrupted runs remain available for review. The optional Supabase mirror does not yet include laboratory records.

### Frontend development

Keep the FastAPI server running on port 8000. In a second PowerShell window, run the following.

```powershell
Set-Location "$env:USERPROFILE\Documents\Codex\Project-ECHO\frontend"
npm.cmd run dev
```

Open http://127.0.0.1:5173. Run `npm.cmd run build` after editing the frontend to update the interface served on port 8000. The shared map layout lives in `frontend/src/world/map.json` and can be regenerated with `.\.venv\Scripts\python.exe tools\build_world_layout.py` from the project folder.

### Optional Supabase persistence

Local SQLite remains the live simulation store. An optional Supabase mirror stores the ECHO records and world state every 30 seconds. To enable it, create the table using `supabase/schema.sql` in your Supabase SQL editor, then set `ECHO_SUPABASE_SYNC=true`, `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the server’s `.env` file. Restart FastAPI after editing the file. The key stays on the server.

To restore a mirror into a new local database, run the following from the project folder with the same settings. The destination must not already exist.

```powershell
.\.venv\Scripts\python.exe tools\restore_supabase.py
```

This creates `echo-restored.db`. To use it, set `ECHO_DB_PATH=echo-restored.db` in `.env` before starting the server. The mirror requires a configured Supabase project and has not been exercised without one.

### Checks

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
Set-Location frontend
npm.cmd run build
```

The tests use temporary databases. The original project features and API are described below.

---

An advanced, EIM1-inspired multi-agent research environment with 10 specialized agents and a simulated virtual world.

> This is an independent implementation of publicly describable multi-agent concepts. It is not an exact clone of any private model or internal system.

## Features

- 10 specialized AI agents
- Shared communication board
- Persistent SQLite memory, notes, projects, tasks and audit events
- Virtual world with simulated agent movement
- Autonomous cycles and manual single-cycle mode
- Gemini API integration, with local demo fallback
- Human-controlled start/pause controls
- Restricted action schema; no arbitrary shell or filesystem tools

## Requirements

- Python 3.11+
- Optional Gemini API key from https://aistudio.google.com/app/apikey
- Or Docker + Docker Compose

## Run locally (Windows)

```powershell
cd project_echo
py -3.12 -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Open `.env` and add your Gemini API key:

```env
GEMINI_API_KEY=your_real_key_here
GEMINI_MODEL=gemini-2.5-flash
```

If you leave the key blank, the app uses its built-in deterministic demo mode.

Start:

```powershell
uvicorn app:app --reload
```

Open http://127.0.0.1:8000

## Run locally (Linux/macOS)

```bash
cd project_echo
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Add GEMINI_API_KEY to .env if you want live model responses
uvicorn app:app --reload
```

## Run with Docker

```bash
cp .env.example .env
# Edit .env and add key if desired
docker compose up --build
```

Open http://localhost:8000

## How to use

1. Open the dashboard.
2. Read or change the shared objective.
3. Press **Run one cycle** to test one pass through all 10 agents.
4. Press **Start** to begin repeated autonomous cycles.
5. Watch the shared board, virtual world, projects, notes and audit log.
6. Press **Pause** to stop autonomous cycles.

### Stage 7 Postgres and Supabase storage

SQLite remains the default. To use a Postgres database, including a Supabase Postgres database, set `ECHO_DATABASE_URL` in the server’s `.env` to the database connection URL. Install the updated Python requirements before starting ECHO. The server applies versioned SQL files from `supabase/migrations/` on startup. The older optional REST mirror is disabled when Postgres is the primary database.

To copy existing local history, stop ECHO first, back up your SQLite file, and configure `ECHO_DATABASE_URL` for an **empty** destination. Before starting ECHO against that destination, run from the project folder

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe tools/migrate_sqlite_to_postgres.py --sqlite echo.db
.\.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000
```

The copy includes agents, messages, notes, projects, tasks, events, settings, memories, experiments and world state when present. It leaves the SQLite source unchanged and copies the running setting as paused. The tool refuses a destination with existing ECHO records. If you later clear `ECHO_DATABASE_URL`, ECHO opens the local SQLite database again. Changes made in Postgres are not copied back automatically.

The Postgres integration test uses a temporary local server. To run it, install the optional `pgserver` package and set `ECHO_TEST_POSTGRES=1` before running `python -m unittest discover -s tests`. A live Supabase project has not been tested. Multi-user access and row-level policies are not implemented by this migration.

## API

- `GET /api/state` - current world state
- `GET /api/health` - health check
- `POST /api/start` - start autonomous cycles
- `POST /api/pause` - pause autonomous cycles
- `POST /api/step` - run one cycle (only while paused)
- `POST /api/objective` - update objective; JSON `{"objective":"..."}`
- `POST /api/message` - post human message; JSON `{"content":"..."}`

Interactive API docs: http://127.0.0.1:8000/docs

## Architecture

- `app.py`: FastAPI server, agent definitions, orchestration loop, model calls, action validation and SQLite persistence.
- `static/index.html`: dashboard and virtual world visualization.
- `data`: optional custom database location via `ECHO_DB_PATH`.

## Safety and limitations

- The virtual world is a 2D dashboard simulation, not a physics engine.
- Agent actions are restricted to message, create note, create project, propose task, move and inspect.
- No arbitrary code execution, shell, browser, personal file access, or self-modification.
- Gemini responses are untrusted model output. The server parses JSON and validates action types before applying them.
- API usage may incur charges or be subject to provider quotas. Check current Gemini API pricing and limits.
- For public deployment, add authentication, HTTPS, rate limiting, CSRF protection, database backups and per-user authorization before exposing it to the internet.

## Suggested next upgrades

1. Add authenticated user accounts.
2. Move SQLite to Supabase/Postgres for multi-user hosting.
3. Add a proper event stream (WebSockets or Server-Sent Events).
4. Add experiment definitions, run IDs, metrics and export.
5. Add a richer virtual world with zones, objects and agent interaction rules.
6. Add agent-specific memory and retrieval.
7. Add evaluation tests for collaboration quality and task completion.
