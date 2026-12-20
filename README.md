# PulseBoard — LLM Observability & AgentOps Platform

Final-year project: a full-stack dashboard for monitoring LLM API usage, errors, agent runs, and costs.

Stack: **Node.js/Express + MongoDB (Mongoose)** backend, **React + Vite + Tailwind + Recharts** frontend.

Every feature in your spec is implemented and wired to real data — nothing is a static mockup.

## Feature → code map

| Category | Features | Where it lives |
|---|---|---|
| Core Features | CallTrace, TokenMeter, LatencyPulse, CostLens, ModelTag | `backend/models/Call.js`, `backend/routes/calls.js`, `frontend/src/pages/CallTrace.jsx` |
| Error Monitoring | ErrorVault, TimeoutRadar, ThrottleWatch, RetryLoop, ExceptionEye, AlertPing | `backend/models/ErrorLog.js`, `backend/routes/errors.js`, `frontend/src/pages/ErrorVault.jsx` |
| Analytics Dashboard | PulseBoard, SuccessMeter, SpeedIndex, TokenGraph, SpendSight, TrendLine | `backend/routes/analytics.js`, `frontend/src/pages/PulseBoard.jsx` |
| Agent Monitoring | AgentTrail, ThoughtPath, ToolTrack, FlowMap, SessionLog, InteractLog | `backend/models/Agent.js`, `backend/routes/agents.js`, `frontend/src/pages/AgentTrail.jsx` |
| Security | AccessTier, KeyVault, MaskShield, AuditTrail | `backend/routes/security.js`, `backend/middleware/{auth,mask,audit}.js`, `frontend/src/pages/Security.jsx` |
| Reports | ExportHub, ErrorDigest, UsageBrief, PerfReport | `backend/routes/reports.js`, `frontend/src/pages/Reports.jsx` |
| Alerts | TokenAlert, BudgetAlert, FailWatch, UptimeAlert | Auto-created inside `calls.js`/`errors.js`, viewed in `frontend/src/pages/AlertPing.jsx` |
| Advanced | LivePulse (auto-refresh), ModelArena, PromptVault, SplitTest, ReplayCast, FeedbackLoop, QualityScore, BenchAuto | `backend/routes/advanced.js`, `backend/models/Prompt.js`, `frontend/src/pages/{ModelArena,PromptVault,CallTrace}.jsx` |

## Setup

### 1. MongoDB
Use a MongoDB Atlas connection string or start the local MongoDB service. In an elevated PowerShell terminal, the local service can be checked and started with:

```powershell
Get-Service MongoDB
Start-Service MongoDB
```

### 2. Backend
Open a VS Code terminal in the project and run:

```powershell
cd backend
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
npm run dev
```

Set `MONGO_URI`, a random `JWT_SECRET` of at least 32 characters, and `PORT=5000` in `backend/.env`. Keep this terminal running. MongoDB must be available before the API starts; the server listens only after connecting successfully.

The backend health check is `http://localhost:5000/api/health`. A healthy response includes `"status":"ok"` and `"database":"connected"`.

### 3. Frontend
Open a second VS Code terminal:

```powershell
cd frontend
npm install
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
npm run dev
```

Vite runs at `http://localhost:5174` and proxies `/api` requests to the backend at `http://localhost:5000`. Open `http://localhost:5174` in the browser. The frontend and backend `.env` files are local-only; do not commit them.

### Render backend and Vercel frontend

The root `render.yaml` configures the Render web service with `backend` as its root directory, `npm ci --omit=dev` as its build command, `npm start` as its start command, and `/api/health` as its health check. Set `MONGO_URI`, a random `JWT_SECRET` of at least 32 characters, `FRONTEND_URL`, and `FRONTEND_ORIGINS` in Render. Set both frontend origin variables to the deployed frontend origin (without a path); comma-separate additional approved origins.

In the frontend host's production build environment, set `VITE_API_BASE_URL` to `https://your-render-service.onrender.com/api`. This lets the deployed frontend call the backend directly; the local Vite proxy remains unchanged. Configure MongoDB Atlas Network Access to allow the Render service's outbound connections. Keep provider API keys and database credentials in the hosting providers' environment settings, never in frontend variables or source files.

To load the optional demo data and account, run `npm run seed` from `backend`. It creates `admin@pulseboard.dev` / `admin123`; change that password immediately. You can also register a normal user from the login screen.

If port 5000 is occupied, identify the process before taking action:

```powershell
$listenerPid = (Get-NetTCPConnection -LocalPort 5000 -State Listen).OwningProcess
Get-CimInstance Win32_Process -Filter "ProcessId = $listenerPid" | Select-Object ProcessId, CommandLine
```

Only stop that exact process if you have verified it is the PulseBoard instance you intend to shut down. Nodemon uses graceful termination on restarts; it will not kill unrelated processes.

### Google sign-in
Create an OAuth 2.0 Client ID with application type **Web application** in Google Cloud Console. Configure:

- **Authorized JavaScript origins:** `http://localhost:5174`
- **Authorized redirect URIs:** none required. This app uses Google Identity Services to return an ID credential to its JavaScript callback; it does not use a redirect flow.
- **OAuth consent screen:** configure the app name, support email, and developer contact. While the app is in Testing, add the Google account(s) used for testing as test users.

Set that same Web application Client ID (the public value ending in `.apps.googleusercontent.com`) in `backend/.env` as `GOOGLE_CLIENT_ID` and `frontend/.env` as `VITE_GOOGLE_CLIENT_ID`. The frontend sends Google's ID credential to `POST /api/auth/google`; the backend asks Google's token-info endpoint to validate it and checks the audience, issuer, expiration, and verified email before creating or linking the account. Do not put a Google client secret in either frontend file.

Forgot-password links are generated directly for local development because no email-delivery provider is configured. Password reset is disabled in production until email delivery is configured.

### Multi-AI Chat
The authenticated **Multi-AI Chat**, Model Comparison, Model Arena, and Multi-AI Evaluation use the same four model entries: Google Gemini (`gemini-3.5-flash-lite`), Groq GPT-OSS 20B (`openai/gpt-oss-20b`), Qwen 3.8 27B via Groq (`qwen/qwen3.8-27b`), and Google Gemma 4 through OpenRouter (`google/gemma-4-26b-a4b-it:free`). Configure `GEMINI_API_KEY`, `GROQ_API_KEY`, and `OPENROUTER_API_KEY` only in `backend/.env`; never add provider keys to frontend environment variables. Free tiers and quotas are capped and may change; verify eligibility in provider consoles. The OpenRouter model ID must end in `:free`; paid OpenRouter models are rejected. The model IDs are shared through the `GEMINI_CHAT_MODEL`, `GROQ_CHAT_MODEL`, `GROQ_QWEN_MODEL`, and `OPENROUTER_CHAT_MODEL` environment settings. Provider requests are independent and there is no automatic paid fallback. Rate limits, exhausted free quotas, missing keys, and timeouts are recorded as failed responses. Each response is saved with available provider model, status, timing, token, and cost data. Conversation history is private to the authenticated owner.

For each chat prompt, the backend recommends a model using a prompt-task classification, configured capability profiles, provider-key availability, and that user's recent recorded call success and latency data. A recent recorded rate limit temporarily lowers a provider's routing eligibility. This is a transparent heuristic, not a benchmark or calibrated confidence score. The recommendation and its reason are saved with the message and displayed separately from the other participants. All four providers are still requested in parallel; if the recommendation fails, the best-ranked successful participant is recorded as the fallback. No paid model is selected automatically.

The chat API is mounted at `/api/chat`: `POST /conversations`, `GET /conversations?search=...`, `GET /conversations/:id`, `PATCH /conversations/:id`, and `DELETE /conversations/:id` manage owned history. `POST /conversations/:id/messages` stores the user message first and returns a message ID; poll `GET /conversations/:id/messages/:messageId` for independently completed provider responses. Retry a single failed result with `POST /conversations/:id/messages/:messageId/retry/:provider`. Each provider call is also logged to `Call` and linked to a backend-generated session ID for Session Tracking & Replay.

**AI Knowledge Graph Explorer** (`/ai-knowledge-graph`) replaces the former AI Connection Network navigation entry; the old network URL redirects to the Explorer. It shows four independent diagrams in a responsive 2×2 layout, one each for Gemini, Groq, Qwen, and OpenRouter. Each diagram is built only from that provider's own saved response and evidence, and updates as the existing Multi-AI Chat polling reports each provider result; no extra AI requests are made. Nodes link the original prompt, provider, actual response or failure, and only that provider's extracted entities and relationships. The overview keeps the most connected concepts readable and provides a “more concepts” node that expands the remaining provider-specific entities. Click nodes or edges to inspect explanations and source excerpts; pan, zoom, drag, hover highlighting, double-click expansion, and per-diagram reset are supported. Provider status and session/model IDs remain associated with the submitted message. Existing graph snapshots are not fabricated or retroactively inferred for messages sent before the Explorer was added.

**AI Execution Flow** (`/ai-execution-flow`) remains an independent authenticated page. It selects from saved conversations and messages and shows the real four-model prompt submission and per-model request, processing, response, and completion/failure events. Per-model timing comes from saved chat response records; unavailable timestamps or metrics are shown as unavailable rather than estimated.

Chat supports PNG, JPEG/JPG, and WEBP images (maximum 4 MB combined), plus UTF-8 TXT, MD, CSV, and JSON documents (maximum 1 MB each; 4 MB combined). Documents are extracted as text on the backend. The configured Gemini model accepts image input; other current chat models report unsupported-image errors rather than pretending to process an image. PDF/DOCX and other formats are rejected. Camera capture uses browser camera permissions where supported; voice dictation uses the browser SpeechRecognition API. WAV, MP3, M4A, MP4, WEBM, MPEG, and MPGA audio up to 8 MB can be transcribed through the backend OpenAI speech-to-text API (`OPENAI_TRANSCRIPTION_API_KEY` or the existing `OPENAI_API_KEY`, using `whisper-1` by default). No provider key is sent to the browser.

The older `POST /api/evaluations/generate` endpoint remains available for saved evaluation runs. It accepts `{ "prompt": "...", "answersOnly": true }` and responds `202 { "data": run }`; poll `GET /api/evaluations/:id` for progress and retry a failed answer with `POST /api/evaluations/:id/retry/:evaluator`. The answers-only mode does not send evaluator requests or a comparison-summary request. The endpoint retains its evaluator workflow for callers that omit `answersOnly` or set it to `false`.

For that optional evaluator workflow, each candidate consensus is the mean of its completed evaluators' weighted overall scores; median, range, standard deviation, criterion means, and the number of contributing judges are stored. The default criterion weights are relevance 15%, correctness 20%, helpfulness 15%, completeness 10%, clarity 10%, instruction following 10%, conciseness 5%, factual consistency 10%, and safety 5%. The weights must sum to 100%; override with `EVALUATION_SCORE_WEIGHTS` in `backend/.env`. If a criterion is unavailable its weight is excluded and the remaining weights are renormalized; weight coverage is reported. A score is withheld until the configured minimum number of judges is met (default 2; override with `EVALUATION_MINIMUM_EVALUATORS` from 1 to 4). Agreement bands (range 0–5, 6–12, and above 12) are application heuristics, not validated truth labels.

After the reviews, Gemini generates a concise comparison summary from the saved answers and evaluation data. This may make up to 21 provider requests per run (4 generations, 16 reviews, and 1 summary), subject to free-tier quotas; missing token/cost values remain unavailable rather than estimated. Evaluation and improvement requests are stored with their own IDs and metadata and are not logged as original user calls. Claims are not independently fact-checked; correctness uncertainty is shown when reviewers cannot confirm facts from supplied evidence.

`GET /api/evaluations?page=1&limit=20&search=...&model=Gemini&score=high` provides persistent, user-owned paginated history (`score` is `high`, `good`, `middle`, or `low`). `GET /api/evaluations/:id` returns a run document (legacy saved evaluations retain their existing shape). Terminal run statuses are `completed`, `partially_completed`, and `failed`; `pending` means work is still in progress.

Use `POST /api/evaluations/:id/retry/:evaluator` to regenerate and reevaluate a failed or partial candidate; it responds `202 { "data": run }`. Use `POST /api/evaluations/:id/improve` with `{ "candidateId": "...", "evaluator": "Gemini", "feedback": "..." }` to generate and persist an improved answer with usage metadata; `feedback` may also be an object containing only `instructions`, `focus`, `preserve`, or `suggestions` (or be omitted to use the selected evaluator's saved review). These routes require a bearer token, are rate-limited, enforce run ownership, and never create original-call log records.

## Sending real LLM call data

Log a call from whichever configured provider API you use. The backend generates a unique session ID if `sessionId` is omitted and returns it with the saved call. Reuse that ID only for calls belonging to the same user request/workflow. Send the actual request start timestamp as `startedAt`; without it, session duration and start time remain unavailable rather than being inferred from latency.
```bash
curl -X POST http://localhost:5000/api/calls \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "Summarize this document",
    "response": "Here is the summary...",
    "model": "gpt-4o",
    "provider": "openai",
    "requestId": "req_example_01",
    "sessionId": "sess_example",
    "systemPrompt": "You are a helpful assistant.",
    "promptTokens": 512,
    "completionTokens": 180,
    "latencyMs": 1240,
    "status": "success",
    "toolCalls": [],
    "retrievedDocuments": []
  }'
```
In your actual app, capture the request start time, provider-reported token usage, response, status, tool executions, and latency, then POST the record when available.
For calls to appear in a non-admin user's evaluation selector, include that user's `Authorization: Bearer <token>` header; ownership is taken from the verified token, never from a caller-supplied `userId`. Unauthenticated integration logs remain available to admins.

The authenticated `POST /api/evaluations/generate` flow assigns one session ID to the user's prompt and automatically records each real answer-generation call (and requested retries/improvements) in `Call`; each record has the exact provider request timestamps, available provider token usage, response/error, and session ID. `GET /api/sessions` lists the authenticated user's persisted sessions (admins can see all sessions), and `GET /api/sessions/:sessionId` returns linked LLM calls plus chronological replay events. Sessions are linked through the exact session ID and stored call IDs; tool events are derived only from each linked call's recorded `toolCalls`. These endpoints require authentication.

## Notes for your viva/demo

- The pricing table in `routes/calls.js` (`PRICING` object) is a simple per-model rate card for CostLens — extend it with real provider pricing.
- `MaskShield` (`middleware/mask.js`) runs a regex-based PII redaction before prompts/responses are persisted — good to point at as a "responsible AI" feature.
- `AuditTrail` records every login, key creation/revocation, role change, and alert acknowledgment — check `/security` as an admin to see it live.
- QualityScore in PromptVault is currently a simulated random score (representing what would normally come from a human rating or an LLM-as-judge call) — swap `Math.random()` in `PromptVault.jsx`'s `runSplitTest` for a real scoring call if you want to extend it.
