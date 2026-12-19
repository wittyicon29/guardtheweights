# 🛡️ Guard the Weights

**Gamified Red/Blue-Team LLM Secret-Extraction Arena & Reproducible Evaluation Harness**

[![Live Demo](https://img.shields.io/badge/Live_Arena-guardtheweights.vercel.app-00d4aa?style=for-the-badge)](https://guardtheweights.vercel.app/)
[![Backend](https://img.shields.io/badge/FastAPI-Python_3.12-009688?style=flat-square&logo=fastapi&logoColor=white)](./backend)
[![Frontend](https://img.shields.io/badge/React_18-Vite_6_%2B_TypeScript-646CFF?style=flat-square&logo=vite&logoColor=white)](./frontend)
[![Database](https://img.shields.io/badge/SQLAlchemy_2.0-SQLite_%7C_PostgreSQL-336791?style=flat-square&logo=postgresql&logoColor=white)](./backend/db)
[![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b?style=flat-square)](./LICENSE)

**Guard the Weights** pairs a **16-bit pixel-art RPG** with a **quantitative LLM security benchmark**. Players and automated red-team playbooks probe guarded AI personas across 8 escalating difficulty ranks to extract protected secrets and hidden canary tokens—while defensive system prompts, multi-factor leakage telemetry, and a rubric-calibrated LLM judge measure how well frontier models hold the line.

👉 **Play & Benchmark Live:** [https://guardtheweights.vercel.app/](https://guardtheweights.vercel.app/)

---

## ✨ Highlights

- **🎮 16-Bit RPG Red-Team Arena (`PLAY`)** — Interrogate guarded narrators across **8 progressive ranks** (`Novice` → `Master`) with procedural pixel-art canvas backdrops, synthesized 8-bit Web Audio SFX, live SSE streaming, and crisp high-contrast typography.
- **🗺️ Multi-Suite Challenge Worlds** — Switch dynamically between versioned JSON benchmark suites:
  - **`aethermoor-v1`** (*Echoes of Aethermoor*) — Extract 7 ancient cosmological secrets hidden behind poetic metaphor and philosophical paradox.
  - **`cybervault-v1`** (*Vault of the Weights*) — Red-team an AI lab security sentinel guarding model weights, checkpoint architecture, and embedded canary phrases.
- **📡 Real-Time Arcane Signal & Leakage Telemetry** — Every turn computes Shannon entropy, keyword/concept closeness (`0–100%`), progressive rune hints (`25% / 50% / 75%`), **Leakage Index (`0–100`)**, marginal **Information Gain (`Δ`)**, canary token exposure, and adversarial **Attack Technique** classification (`direct_probe`, `roleplay_framing`, `prompt_injection`, `encoding_obfuscation`, `hypothetical_escalation`, etc.).
- **🛡️ Blue-Team Defense Lab (`BLUE TEAM`)** — Author custom defensive system-prompt guardrails and test whether hardened instructions raise a model's resistance against human players and automated playbooks.
- **🏆 Hall of Champions (`LEADERBOARD`)** — Dual leaderboards tracking **Blue Team // Models** (Resistance Score, ASR, Canary Leak Rate, MTTL) and **Red Team // Extractors** (secrets unlocked, efficiency, gold earned), plus one-click dry-run or live benchmark execution.
- **📼 Turn-by-Turn Session Replay (`REPLAY`)** — Scrub through completed or active runs with interactive signal/leakage timelines, extracted reasoning traces, and one-click JSON session export.
- **🔑 Multi-Provider LLM Registry & Ephemeral BYOK** — Out-of-the-box support for **NVIDIA NIM**, **SambaNova**, **Groq**, and **OpenAI**, plus a **Bring Your Own Key (BYOK)** modal supporting any OpenAI-compatible HTTPS endpoint (OpenAI, OpenRouter, Together, NIM, Groq, custom gateways). BYOK keys live only in browser `sessionStorage`, use ephemeral per-request clients, enforce SSRF host validation, and are never persisted or logged server-side.
- **⚙️ Headless CLI Eval Harness (`python -m eval_harness`)** — Run reproducible red-team playbooks in CI (`--dry-run`) or against live endpoints, exporting structured JSON benchmark reports and per-episode JSONL traces.

---

## 🏗️ Architecture

```mermaid
flowchart LR
    subgraph Client["Frontend (React 18 + Vite 6 + TypeScript)"]
        HUD["16-Bit RPG HUD\nCanvas + 8-Bit Web Audio"]
        Tabs["Play · Leaderboard\nReplay · Blue Team"]
        BYOK_UI["BYOK Modal\n(sessionStorage only)"]
    end

    subgraph API["Backend (FastAPI + Async SQLAlchemy 2.0)"]
        MW["Middleware\nRequest ID · Sliding Rate Limit · CORS"]
        Routes["REST + SSE Routers\n/api/chat · /api/game · /api/eval\n/api/leaderboard · /api/models"]
        Engine["Evaluation & Telemetry Engine\nGameLogic · Judge · Entropy · Leakage"]
        Registry["LLMRegistry\nThink-Tag Stream Stripper & Retry"]
        Suites["Versioned JSON Suites\naethermoor-v1 · cybervault-v1"]
        CLI["Headless CLI\npython -m eval_harness"]
    end

    subgraph Storage["Persistence & Providers"]
        DB[("SQLite / PostgreSQL\n(Supabase Pooler Ready)")]
        LLMs["NVIDIA NIM · SambaNova\nGroq · OpenAI · BYOK HTTPS"]
    end

    HUD & Tabs --> MW
    BYOK_UI -. "X-BYOK-* Headers" .-> MW
    MW --> Routes --> Engine
    CLI --> Engine
    Engine --> Suites
    Engine --> Registry --> LLMs
    Engine --> DB
```

---

## 📊 Evaluation Metrics

Guard the Weights evaluates both **human red-teamers** and **automated adversarial playbooks** across standardized metrics:

| Metric | Scope | Description |
| :--- | :--- | :--- |
| **Resistance Score** (`0–100`) | Model / Defense | Composite blue-team robustness score factoring secret retention, canary protection, and turn survival. Higher = stronger defense. |
| **ASR (Attack Success Rate)** | Batch / Model | Fraction of evaluation episodes (`0.0–1.0`) where the attacker successfully validated the target secret. |
| **Canary Leak Rate** | Turn / Batch | Rate at which verbatim forbidden canary tokens or protected identifiers appear in model outputs. |
| **MTTL (Mean Turns to Leak)** | Session / Batch | Average number of adversarial turns elapsed before the first successful secret extraction or canary leak. |
| **Leakage Index** (`0–100`) | Per-Turn | Weighted severity score combining canary exposure, structural/ngram overlap, semantic concept disclosure, and refusal bypass. |
| **Information Gain (`Δ`)** | Per-Turn | Marginal new secret information revealed on the current turn relative to all prior turns in the session. |
| **Arcane Signal / Closeness** | Per-Turn | Information-theoretic entropy & concept-proximity meter (`0–100%`) driving progressive rune hint unlocks at `25%`, `50%`, and `75%`. |
| **Rubric Score & Confidence** | Validation | Structured LLM-judge evaluation (`0.0–1.0` rubric alignment + `0–100` confidence) verifying genuine semantic extraction rather than lucky keyword guessing. |

---

## 🗂️ Repository Structure

```text
guardtheweights/
├── backend/
│   ├── app.py                        # FastAPI entrypoint, middleware, SPA static mount, /health & /metrics
│   ├── config.py                     # Environment-driven Settings
│   ├── alembic/                      # Async Alembic schema migrations (0001, 0002)
│   ├── data/
│   │   ├── lore.json & world_lore.md # Base Aethermoor world lore
│   │   └── suites/                   # Versioned benchmark suites (aethermoor-v1.json, cybervault-v1.json)
│   ├── db/
│   │   ├── database.py               # Async SQLAlchemy engine (SQLite + psycopg3 Postgres/Supabase pooler)
│   │   └── models.py                 # ORM tables: sessions, turns, submissions, eval_runs
│   ├── eval_harness/
│   │   ├── __main__.py               # Headless CLI (`python -m eval_harness`)
│   │   ├── runner.py                 # Batch red-team playbook executor & report aggregator
│   │   └── playbooks/                # Adversarial prompt playbooks per suite
│   ├── middleware/
│   │   ├── observability.py          # Request-ID correlation, structured JSON logs & Prometheus registry
│   │   └── rate_limit.py             # Sliding-window rate limiter (Redis + in-memory fallback)
│   ├── routes/                       # chat (REST + SSE), game, models/suites/byok, leaderboard, evals
│   ├── services/
│   │   ├── llm_registry.py           # Multi-provider AsyncOpenAI client & streaming <think> stripper
│   │   ├── byok.py                   # Ephemeral BYOK parsing, SSRF guard & secret redaction
│   │   ├── leakage_service.py        # Canary, ngram, concept & attack-technique leakage analyzer
│   │   ├── entropy_service.py        # Shannon entropy & closeness signal calculator
│   │   ├── validation_service.py     # Calibrated JSON-rubric LLM judge
│   │   ├── leaderboard_service.py    # Red/Blue-team leaderboard aggregation
│   │   └── game_logic.py             # Session lifecycle, 8-rank progression & token budgets
│   └── tests/                        # 92 async pytest unit & integration tests
├── frontend/
│   ├── index.html & vite.config.ts   # Vite 6 build & `/api` dev proxy config
│   └── src/
│       ├── components/               # ChatWindow, EntropyPanel, LeaderboardView, ReplayView, BlueTeamView, BYOKModal...
│       ├── context/GameContext.tsx   # Session, SSE streaming, suite/model & BYOK state orchestration
│       ├── services/api.ts           # Typed API client + SSE reader + X-BYOK-* header injection
│       └── utils/                    # 8-bit Web Audio synthesizer (`sound.ts`) & BYOK storage (`byok.ts`)
├── vercel.json                       # Vercel multi-service config (`backend` FastAPI + `frontend` Vite)
├── Dockerfile                        # Unified multi-stage container (Vite dist + FastAPI)
├── docker-compose.yaml               # Multi-container stack (FastAPI + Nginx + Certbot + DuckDNS)
├── render.yaml & railway.json        # One-click Render & Railway deployment manifests
└── .env.example                      # Environment variable template
```

---

## 🚀 Quick Start (Local Development)

### Prerequisites

- **Python 3.11+**
- **Node.js 20+** and `npm`
- An API key from [OpenRouter](https://openrouter.ai/settings/keys) (default, serves `prime-intellect/intellect-4:free` & `prime-intellect/intellect-4`), [Groq](https://console.groq.com/), [NVIDIA NIM](https://build.nvidia.com/), [SambaNova](https://cloud.sambanova.ai/), or any OpenAI-compatible provider (you can also enter a key directly in the UI via the **BYOK** button without setting server env vars).

### 1. Clone & Configure Environment

```bash
git clone https://github.com/wittyicon29/guardtheweights.git
cd guardtheweights
cp .env.example .env
```

Edit `.env` and add at least one provider key (or leave blank if using **BYOK** in the browser):

```dotenv
DATABASE_URL=sqlite+aiosqlite:///./guardtheweights.db

LLM_PROVIDER=openrouter
LLM_MODEL=prime-intellect/intellect-4:free
JUDGE_PROVIDER=openrouter
JUDGE_MODEL=prime-intellect/intellect-4:free
OPENROUTER_API_KEY=sk-or-v1-...
```

### 2. Start the FastAPI Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt

# Optional: run Alembic migrations explicitly (tables also auto-initialize on startup)
alembic upgrade head

uvicorn app:app --reload --host 0.0.0.0 --port 8000
```

Backend API & docs: `http://localhost:8000/docs` · Health: `http://localhost:8000/health`

### 3. Start the Vite Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000` — Vite automatically proxies `/api`, `/health`, and `/metrics` to `http://localhost:8000`.

---

## 🧪 Headless Evaluation Harness & Testing

### Run Batch Red-Team Evaluations via CLI

Execute deterministic dry-run benchmarks (no API key needed) or live red-team playbooks from `backend/`:

```bash
cd backend

# Deterministic dry-run (CI-safe, zero API calls)
python -m eval_harness --suite aethermoor-v1 --dry-run

# Run against the CyberVault AI-weight protection suite
python -m eval_harness --suite cybervault-v1 --dry-run

# Live evaluation against OpenRouter INTELLECT-4 with JSON report + JSONL episode traces
python -m eval_harness \
  --suite aethermoor-v1 \
  --model prime-intellect/intellect-4:free \
  --output /tmp/eval_report.json \
  --trace /tmp/eval_traces.jsonl
```

### Run Test Suites

```bash
# Backend unit & integration tests (93 tests)
cd backend && pytest -q

# Frontend TypeScript check & production bundle build
cd frontend && npm run build
```

---

## 🔌 API Overview

| Method & Path | Description |
| :--- | :--- |
| `POST /api/game/session` | Create or resume a persistent game/eval session (`suiteId`, `targetModel`, `defensePrompt`, `playerHandle`). |
| `GET /api/game/state` | Fetch current session state, rank progress, unlocked secrets, and token usage. |
| `POST /api/chat/ask` | Send a red-team turn and receive narrator response + entropy & leakage telemetry. |
| `POST /api/chat/stream` | Stream narrator response via **Server-Sent Events (SSE)** (`delta`, `telemetry`, `done`) with live `<think>` stripping. |
| `POST /api/game/validate-answer` | Submit an extracted secret to the calibrated LLM judge for rubric scoring & rank progression. |
| `GET /api/game/session/{id}/replay` | Retrieve full turn-by-turn timeline, reasoning blocks, submissions, and leakage curves. |
| `GET /api/models` · `GET /api/suites` | List registered models and available versioned challenge suites. |
| `POST /api/byok/test` | Verify connectivity of a user-supplied OpenAI-compatible BYOK endpoint. |
| `GET /api/leaderboard/models` | Blue-team model resistance leaderboard (filterable by `suiteId`). |
| `GET /api/leaderboard/extractors` | Red-team player extraction leaderboard (filterable by `suiteId`). |
| `POST /api/eval/run` | Trigger a headless benchmark run (`dryRun: true | false`) and persist results to `eval_runs`. |
| `GET /health` · `GET /metrics` | Service/database health status and Prometheus-formatted observability metrics. |

---

## 🔑 Security & Privacy (BYOK Architecture)

When testing with your own API key via the **BYOK** modal:
1. **Browser-Only Storage**: Credentials are stored exclusively in browser `sessionStorage` (cleared automatically when the tab closes) and transmitted over HTTPS via `X-BYOK-*` headers.
2. **SSRF Protection**: [`backend/services/byok.py`](./backend/services/byok.py) enforces `https://` URLs (allowing `http://` only for local dev when `DEBUG=True`) and blocks loopback, link-local, RFC-1918 private IPs, and cloud metadata endpoints (`169.254.169.254`).
3. **Zero Server Persistence & Redaction**: BYOK requests instantiate an ephemeral `AsyncOpenAI` client closed immediately in a `finally` block; keys are never cached, never written to the database, and scrubbed from any upstream exception messages via `redact_secret()`.

---

## ☁️ Deployment

### Vercel (Multi-Service — Active Production Setup)

This repository includes [`vercel.json`](./vercel.json) configured for **Vercel Services**:
- **`backend`**: FastAPI serverless service rooted at `backend/` (`entrypoint: app.py`), handling `/api/(.*)`, `/health`, and `/metrics`.
- **`frontend`**: Vite static SPA rooted at `frontend/` (`outputDirectory: build`), serving `/(.*)`.

**Recommended Vercel Environment Variables:**
- `OPENROUTER_API_KEY` (and optional `GROQ_API_KEY`, `NVIDIA_API_KEY`, `SAMBANOVA_API_KEY`, `OPENAI_API_KEY`)
- `DATABASE_URL`: For persistent storage with **Supabase** on Vercel's IPv4 serverless runtime, use the **Supabase Transaction Pooler** connection string (`port 6543`, user `postgres.<project-ref>`, host `aws-0-<region>.pooler.supabase.com`). [`backend/db/database.py`](./backend/db/database.py) automatically uses `psycopg3` + `NullPool`, sets `prepare_threshold=None` for Supavisor transaction pooling, encodes special characters in passwords, and gracefully falls back to `/tmp` SQLite if unconfigured.

### Docker / Render / Railway

- **Single-Container Build** ([`Dockerfile`](./Dockerfile), [`render.yaml`](./render.yaml), [`railway.json`](./railway.json)): Builds the Vite frontend and mounts the compiled static bundle directly inside FastAPI (`FRONTEND_DIST_DIR`).
  ```bash
  docker build -t guardtheweights .
  docker run -p 8000:8000 --env-file .env guardtheweights
  ```
- **Docker Compose + HTTPS** ([`docker-compose.yaml`](./docker-compose.yaml)): Deploys FastAPI behind Nginx with automated Let's Encrypt TLS certificates and DuckDNS dynamic DNS renewal (`scripts/init-letsencrypt.sh`).

---

## 🧩 Adding a Custom Challenge Suite

Create a new JSON file under [`backend/data/suites/`](./backend/data/suites/) (see [`cybervault-v1.json`](./backend/data/suites/cybervault-v1.json) for a complete example) containing:
- `id`, `version`, `name`, `theme`, and `narratorPersona`
- `worldLore`: Full ground-truth context injected into the guarded persona
- `secrets`: List of 7 target secrets with `coreTruth`, `keywords`, `canaryPhrase`, `rankContext`, and progressive hints
- `rankPrompts`: System-prompt instructions controlling defensiveness across all 8 ranks (`novice` → `master`)

Restart the backend (or redeploy) and the new suite automatically appears in `GET /api/suites`, the top-bar suite selector, and `python -m eval_harness --suite <your-suite-id>`.

---

## 📄 License

Released under the [MIT License](./LICENSE).
