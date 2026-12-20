# deskı

![Next.js](https://img.shields.io/badge/Next.js-15-000000?style=flat-square&logo=next.js&logoColor=white)
![React](https://img.shields.io/badge/React-19-20232a?style=flat-square&logo=react&logoColor=61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-147d53?style=flat-square&logo=mongodb&logoColor=white)
![Groq](https://img.shields.io/badge/AI-Groq_LLM-f55036?style=flat-square)
![Telegram](https://img.shields.io/badge/Telegram-Bot_API-26A5E4?style=flat-square&logo=telegram&logoColor=white)
![Zod](https://img.shields.io/badge/Validation-Zod-3E67B1?style=flat-square)
![Deploy](https://img.shields.io/badge/Deploy-Render-46e3b7?style=flat-square&logo=render&logoColor=0b1f16)
![License](https://img.shields.io/badge/License-Apache_2.0-147d53?style=flat-square)

**An autonomous AI proposal agent with deterministic business-rule guardrails and human-in-the-loop approval.**

Built by **Ujjwal Paliwal** ([GitHub](https://github.com/Ujjwalpaliwal)) · Contact: `ujjwalpaliwal35@gmail.com`

---

## Overview

**deski** is a hybrid LLM + rule-engine workflow agent that turns plain-language project briefs into structured, review-ready proposals.

Instead of letting a language model invent estimates or auto-send risky documents, **deski** splits responsibility cleanly:

- **The AI agent (Groq)** handles language tasks: extracting requirements, scoping modules, drafting proposals, writing deployment notes, and applying revision feedback.
- **Deterministic engines (TypeScript)** own calculations and governance: rule evaluation, timeline estimation, risk scoring, and publish-vs-escalate decisions.
- **Human-in-the-loop controls (Admin Portal + Telegram)** handle approvals, rejections, overrides, configuration, and AI-assisted revisions.

---

## System Architecture

```mermaid
flowchart TB
    subgraph Clients["Client Channels"]
        WebUI["Web App (/, /inquiry, /track)"]
        TgUser["Telegram Bot (Client Tracking)"]
    end

    subgraph Admins["Admin Channels"]
        AdminUI["Admin Console (/admin)"]
        TgAdmin["Telegram Bot (Authorized Admins)"]
    end

    subgraph Server["Next.js 15 App Router (Node.js Runtime)"]
        API["REST API Routes"]
        Auth["Session & Auth Guards<br/>(Admin HMAC Cookie / Client scrypt + 30m Cookie / TG Auth Code)"]
        Orch["Execution Orchestrator<br/>(Claim, Retry, Recovery Loop)"]
        Rules["Deterministic Engines<br/>(Cost, Timeline, Decision)"]
        Render["Document Engine<br/>(HTML Preview & pdf-lib PDF)"]
        Bot["Telegram Command Router<br/>(Webhook or Local Long Polling)"]
    end

    subgraph External["External Services"]
        Groq["Groq LLM API<br/>(Schema-Validated JSON)"]
        TgAPI["Telegram Bot API"]
        Mongo["MongoDB<br/>(Indexed Collections)"]
    end

    WebUI --> API
    AdminUI --> API
    TgUser --> TgAPI
    TgAdmin --> TgAPI
    TgAPI <--> Bot

    API --> Auth
    Bot --> Auth
    API --> Orch
    Bot --> Orch

    Orch --> Groq
    Orch --> Rules
    Orch --> Render

    API <--> Mongo
    Orch <--> Mongo
    Bot <--> Mongo
```

### Stack

| Layer | Technology |
| --- | --- |
| Frontend & API | Next.js 15 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS 4 + custom CSS animations & design tokens |
| Database | MongoDB via Mongoose (indexed collections + TTL expiry) |
| AI / LLM | Groq Chat Completions API (structured JSON mode + retries) |
| Validation | Zod (API payloads, settings, and model outputs) |
| Document Export | Custom HTML renderer + `pdf-lib` PDF generator |
| Messaging | Telegram Bot API (HTTPS webhook in prod, long polling in dev) |
| Auth & Crypto | Salted `scrypt` password hashes, HMAC-SHA256 cookies, AES-256-GCM token copies |
| Deployment | Single Render web service with `/api/health` checks |

---

## How the AI Agent Works

Every brief (or revision request) creates a durable `Execution` record in MongoDB and runs through a deterministic, multi-stage pipeline with persistent stage logs, token counts, latency, and automatic recovery.

```mermaid
flowchart LR
    A["1. Intake & Redaction<br/>(Strip PII from prompt)"] --> B["2. Requirement Analysis<br/>(Groq → Zod analysisSchema)"]
    B --> C["3. Rule Evaluation<br/>(Estimate, Timeline, Risk)"]
    C --> D["4. Proposal Drafting<br/>(Groq → Zod proposalSchema)"]
    D --> E["5. HTML & PDF Build<br/>(Versioned Proposal Doc)"]
    E --> F{"6. Decision Engine"}
    F -->|"All rules pass"| G["Auto-Publish<br/>(Live to Client)"]
    F -->|"Any rule flagged"| H["Escalate<br/>(Admin Portal + Telegram)"]
```

### Privacy & Redaction
Before any prompt reaches Groq, personal identifiers (`clientEmail`, `clientName`, `companyName`, email addresses, and phone numbers) are stripped from the brief payload. Contact details are stored only in MongoDB for tracking and follow-up.

### Reliability & Recovery
- Executions are claimed atomically (`queued` → `processing`) with idempotency keys to avoid duplicate runs.
- Invalid JSON or transient Groq errors trigger bounded retries with schema hints and rate-limit backoff.
- An in-process recovery loop (`src/instrumentation-node.ts`) detects stuck runs and requeues them automatically.

---

## User Flow

```mermaid
sequenceDiagram
    actor Client
    participant Web as Web App (/, /track)
    participant API as Next.js API & DB
    participant Agent as Orchestrator + Groq
    participant TG as Telegram Bot

    Client->>Web: Submit project brief + email + password
    Web->>API: POST /api/inquiries
    API->>API: Hash password (scrypt), save Inquiry + queued Execution
    API->>API: Issue 30m httpOnly client session cookie
    API-->>Web: Return short ref (#XXXXXX) + private tracking URL
    API->>Agent: Run background execution via after()

    Agent->>Agent: Redact PII → Analyze → Evaluate Rules → Draft Proposal
    alt Clean proposal
        Agent->>API: Save Proposal (published)
    else Escalated for review
        Agent->>API: Save Proposal (pending_review)
        Agent->>TG: Alert authorized admins with decision summary
    end

    Client->>Web: Visit /track (email + password → 30m session)
    Web-->>Client: Show status, HTML preview, PDF download, or Delete
    Client->>TG: Send /track → email → password
    TG->>TG: Delete password message immediately, open 15m session
    TG-->>Client: Show live progress timeline + Delete / Refresh / Lock
```

### Client Capabilities
- **Submit a brief** from the minimalistic composer on `/` (or full form at `/inquiry`).
- **Track live status** via private tracking link (`/track/<token>`) or password-protected account lookup (`/track`).
- **Respond to published proposals**: accept, decline, or request AI revisions directly from the tracking page.
- **Check status in Telegram** (`/track`) using email + password verification with a 15-minute session and immediate password message deletion.
- **Delete own records** from either `/track` or the authenticated Telegram tracking session.

---

## Admin Flow

```mermaid
flowchart TD
    Login["Admin signs in at /admin/login<br/>(Signed httpOnly deski_admin cookie)"] --> Dash["/admin/dashboard<br/>(Aggregated $group stats)"]
    Dash --> Inq["/admin/inquiries<br/>Search, inspect brief, view runs/proposals, delete"]
    Dash --> Exec["/admin/executions<br/>Inspect stages, tokens, errors, retry, delete"]
    Dash --> Prop["/admin/proposals<br/>Single-column table → Preview panel"]
    Dash --> Set["/admin/settings<br/>Integration health, rules, Telegram setup"]

    Prop --> Act{"Admin Action"}
    Act -->|"Approve & publish"| Pub["Status → published<br/>Client notified"]
    Act -->|"Reject with note"| Rej["Status → rejected<br/>Inquiry marked revision_requested"]
    Act -->|"Ask AI to revise"| Rev["New revision Execution<br/>Creates vN+1, supersedes old"]
    Act -->|"Delete"| Del["Remove proposal<br/>Relink latest remaining version"]

    Set --> TgSetup["Generate one-time auth code<br/>Send /auth <code> in Telegram"]
    TgSetup --> TgBot["Authorized Telegram Admin<br/>(/pending, /dashboard, /approve,<br/>/reject, /revise, /pause, /resume)"]
```

### Admin & Telegram Bot Security
- **Public Telegram users** cannot create briefs or run admin commands. They can only authenticate with their own client account via `/track` to check status or delete their own records.
- **Telegram admins** authorize once with a hashed, expiring, **single-use** code generated from **Admin → Settings** (`/auth <code>`, consumed atomically in MongoDB).
- **Web admin routes** verify a signed `httpOnly` cookie on every API call.
- **Audit logging** records approvals, rejections, revisions, settings updates, Telegram auth/revocations, and deletions.

---

## AI Revision Loop

```mermaid
flowchart LR
    Req["Change Request<br/>(Client, Admin Portal, or /revise)"] --> NewExec["Queue Revision Execution<br/>(Linked to Base Proposal)"]
    NewExec --> ReAnalyze["Re-analyze with<br/>Prior Analysis + Note"]
    ReAnalyze --> ReRule["Re-run Deterministic Rules<br/>(Estimate, Timeline, Risk)"]
    ReRule --> Draft["Draft Proposal vN+1<br/>(Preserve unaffected sections)"]
    Draft --> Supersede["Mark previous live version<br/>as superseded"]
    Supersede --> Gate{"Decision Engine"}
    Gate -->|"Pass"| Live["Publish vN+1"]
    Gate -->|"Flag"| Review["Hold for Admin Review"]
```

---

## Data Model

```mermaid
erDiagram
    CLIENT_ACCOUNT {
        string email PK
        string passwordHash "salted scrypt"
        date lastLoginAt
    }
    INQUIRY {
        ObjectId _id PK
        string source "web | admin | telegram-demo"
        string clientEmail FK
        string projectDescription
        string status
        string trackingTokenHash
        string trackingTokenCipher
        ObjectId publishedProposalId FK
    }
    EXECUTION {
        ObjectId _id PK
        ObjectId inquiryId FK
        string type "inquiry | revision"
        string executionStatus
        array stages
        array events
        object decision
        ObjectId finalProposalId FK
    }
    PROPOSAL {
        ObjectId _id PK
        ObjectId inquiryId FK
        ObjectId executionId FK
        number version
        object structuredContent
        object decision
        string publicationStatus
        string html
    }
    SETTINGS {
        string key PK "company"
        object company
        object autonomy
        object rules
        string telegramAuthCodeHash
    }
    TELEGRAM_ADMIN {
        string telegramUserId PK
        string status "active | revoked"
        date lastSeenAt
    }
    AUDIT_EVENT {
        ObjectId _id PK
        string actor
        string action
        string target
    }

    CLIENT_ACCOUNT ||--o{ INQUIRY : "owns"
    INQUIRY ||--o{ EXECUTION : "triggers"
    INQUIRY ||--o{ PROPOSAL : "produces"
    EXECUTION ||--o| PROPOSAL : "creates"
```

---

## Project Structure

```text
src/
├── app/
│   ├── page.tsx                       # Minimalistic landing page
│   ├── inquiry/page.tsx               # Dedicated 3-step inquiry form
│   ├── track/                         # Password-protected client tracking & live link page
│   ├── proposal/[id]/page.tsx         # Standalone HTML proposal viewer
│   ├── admin/
│   │   ├── login/page.tsx             # Admin sign-in
│   │   └── (console)/                 # Dashboard, Inquiries, Executions, Proposals, Settings
│   └── api/                           # REST endpoints (inquiries, client auth, admin, telegram, health)
├── components/                        # Logo, landing composer, typewriter word, inquiry wizard, email lookup, UI primitives
├── lib/
│   ├── ai/                            # Groq JSON client & multi-stage orchestrator
│   ├── engines/                       # Deterministic estimate, timeline, and decision engines + tests
│   ├── proposal/                      # HTML & PDF generators
│   ├── schemas/                       # Zod validation schemas
│   ├── telegram/                      # Bot client, commands, admin helpers, polling, handlers & services
│   ├── auth.ts / auth-token.ts        # Admin session cookie signing & verification
│   ├── client-auth.ts                 # Client scrypt hashing & 30m session helpers
│   ├── db.ts / models.ts              # MongoDB connection pooling & indexed schemas
│   └── settings.ts                    # Cached runtime settings & one-time migrations
└── instrumentation-node.ts            # In-process recovery loop & local Telegram polling bootstrap
```

---

## Local Development

```bash
npm install
cp .env.example .env.local   # Fill in MONGODB_URI, GROQ_API_KEY, ADMIN_PASSWORD, ADMIN_SESSION_SECRET, etc.
npm run dev
```

When `APP_URL` is local HTTP (not `https://`), Telegram automatically switches to **long polling** so you can test the bot locally without a tunnel or public URL.

### Verification Commands

```bash
npm run typecheck   # TypeScript check
npm run lint        # ESLint check
npm test            # Deterministic engine unit tests
npm run build       # Production Next.js build
```

---

## Deployment (Render)

1. Push the repository to GitHub and create a new **Web Service** on [Render](https://render.com) (or use the included `render.yaml`).
2. Configure environment variables:
   - `MONGODB_URI`
   - `GROQ_API_KEY`
   - `GROQ_MODEL` (default: `openai/gpt-oss-20b`)
   - `ADMIN_PASSWORD`
   - `ADMIN_SESSION_SECRET` (strong random secret — used to sign both admin and client session cookies)
   - `TELEGRAM_PERSONAL_BOT_TOKEN`
   - `TELEGRAM_PERSONAL_WEBHOOK_SECRET`
   - `APP_URL` (leave empty on first deploy, then set to the `https://<your-app>.onrender.com` URL Render assigns)
3. Health check path is `/api/health`.
4. After deployment, open **Admin → Settings**:
   - Click **Register webhook** (HTTPS required).
   - Click **Generate new auth code** and send `/auth <code>` to your Telegram bot.
   - Click **Send test message** to verify end-to-end delivery.

---

## License

Licensed under the Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
