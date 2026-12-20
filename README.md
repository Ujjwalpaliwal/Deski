# Deski

**From project brief to proposal — with rules you can trust.**

Deski is an inquiry-to-proposal application. A client sends a brief through the web form or through Telegram. The app extracts structured requirements with Groq, checks pricing, timeline, and publish rules, and creates an HTML proposal with a PDF download. An admin can approve the proposal from the Telegram bot or the admin portal. A client or an admin can suggest changes and the AI reworks the proposal. Clients can track one proposal with a private link, or find all their proposals by email.

This README describes the **current single-workspace release**. It does not describe the planned multi-tenant version. In this release there is one company workspace, one admin password, one set of company rules, and one Telegram bot.

The app deploys as **one Render free web service**. A free uptime ping keeps the service awake. No Vercel or GitHub Actions setup is needed.

## Current features

- Landing page at `/` with a hero, the full flow, and the brief form on the same page.
- Public web inquiry form at `/inquiry` with a private tracking link.
- Public Telegram demo with `/demo <project brief>`.
- One Telegram bot for the public demo, admin approval, and AI revisions.
- Proposal approval from the Telegram bot (`/approve`, `/reject`) or the admin portal.
- AI revisions: a client change request, an admin request, or `/revise` starts a new AI run, re-checks rules, and creates a new proposal version.
- Tracking by private link at `/track/<token>` or by email at `/track` (lists every proposal for that email).
- Two structured Groq calls per execution: requirement analysis and proposal writing.
- Deterministic pricing, timeline, and publish-decision engines separate from the LLM.
- Zod validation for model output and API input.
- HTML proposal preview, editable proposal content, and PDF download.
- Admin console at `/admin` for inquiries, executions, proposals, and settings.
- Private tracking page at `/track/<token>` with status polling.
- Telegram admin access through `/auth <code>`, with hashed, single-use, expiring codes.
- Audit events for admin and Telegram actions.
- Persistent execution stages, events, token usage, latency, retries, and errors.
- In-process recovery loop for queued or stuck executions while the service is awake.
- Health endpoint at `/api/health` for Render checks and uptime pings.

## Current architecture

| Layer | Implementation |
| --- | --- |
| Web app | Next.js 15 App Router, React 19, TypeScript |
| Styling | Tailwind CSS 4 and component CSS files |
| Database | MongoDB with Mongoose |
| LLM | Groq chat completions API with JSON output |
| Validation | Zod |
| PDF | pdf-lib |
| Bot | Telegram Bot API webhook |
| Deployment | Render free web service, kept awake by an uptime ping |

### Main data collections

| Collection | Purpose |
| --- | --- |
| `Inquiry` | Client brief, contact details, status, hashed tracking token, encrypted tracking token copy for email lookup, client response |
| `Execution` | Run type (`inquiry` or `revision`), run status, model, stages, events, token usage, retries, errors, decision, final proposal |
| `Proposal` | Generated content, pricing, timeline, risk, decision, publication status, revision instructions, HTML |
| `Settings` | Company details, pricing rules, timeline rules, autonomy rules, terms, Telegram auth code |
| `TelegramAdmin` | Authorized Telegram users and their status |
| `AuditEvent` | Admin and Telegram actions |

### Request and execution flow

1. A brief arrives from `/` or `/inquiry`, or from Telegram `/demo`.
2. The app saves an `Inquiry` and a queued `Execution`.
3. A tracking token is returned once. Its SHA-256 hash and an encrypted copy are stored. The encrypted copy is used only for email lookup.
4. `after()` starts `processExecution()` outside the submit response.
5. The orchestrator claims the queued execution and marks it `processing`.
6. Groq extracts structured requirements. Zod validates the JSON.
7. Pricing, timeline, and decision engines run from stored `Settings`.
8. Groq writes proposal content. Zod validates the JSON.
9. The app renders HTML, creates a `Proposal`, and records stages and events.
10. The execution becomes `succeeded` or `failed`.
11. A clean proposal publishes automatically. Others wait as `pending_review` for approval.
12. An admin approves or rejects from Admin → Proposals, or from Telegram with `/approve <proposalId>` or `/reject <proposalId> [reason]`.
13. A client can follow the run at `/track/<token>`. They can accept, decline, or request changes. A change request starts a `revision` execution.
14. An admin can also ask the AI to revise from the proposals page or with `/revise <proposalId> <changes>` in Telegram.
15. The revision run updates the analysis, re-calculates price and timeline, writes a new proposal version, retires the old live version, and sends the new version for approval (or publishes it when every rule passes).
16. A client can find all proposals for their email at `/track`.
17. A published proposal opens at `/proposal/<id>?token=<token>` and can be downloaded as PDF.

Current execution status values are `queued`, `processing`, `succeeded`, and `failed`.

Current inquiry status values include `submitted`, `processing`, `awaiting_review`, `published`, `accepted`, `declined`, `revision_requested`, and `failed`.

Proposal publication status values include `published`, `pending_review`, `rejected`, and `superseded`. A new version marks older live versions as `superseded`.

### Decision rules

The decision engine publishes a proposal only when all configured checks pass. Otherwise it escalates the proposal for review.

Checks include:

- Structured output is valid.
- Autonomy is not paused.
- Autonomy mode is `autonomous`.
- No critical information is missing.
- Complexity is within the configured autonomy limit.
- The requested deadline is realistic.
- The client budget meets the company minimum.
- The price range maximum is within the autonomous amount limit.
- No unresolved technical risks remain.

A proposal that passes is published automatically. A proposal that fails any check is saved as `pending_review` for the admin.

### Retries and recovery

- Model calls retry short-term rate limits and server errors inside the Groq client.
- An execution can be retried up to 3 times by the orchestrator.
- A stuck `processing` execution older than 8 minutes is recovered.
- `GET /api/jobs/process` and `POST /api/jobs/process` run recovery and process queued runs when called with `Authorization: Bearer <CRON_SECRET>` or `Authorization: Bearer <JOB_SECRET>`.
- On Render, an in-process recovery loop runs every 5 minutes while the Node server is awake. Set `RECOVERY_INTERVAL_MS` to change the interval.
- The admin can also click **Process queued runs** on the Executions page.

## Local setup

### Requirements

- Node.js 20 or newer (Node 22 is recommended)
- A MongoDB database, such as MongoDB Atlas
- A Groq API key
- A Telegram bot token from BotFather
- Optional: a public HTTPS URL for Telegram webhooks; use a tunnel such as ngrok or Cloudflare Tunnel for local Telegram testing

### Steps

```bash
npm install
cp .env.example .env.local
# Fill in .env.local
npm run dev
```

Open `http://localhost:3000`.

Useful pages and endpoints:

| URL | Purpose |
| --- | --- |
| `/` | Landing page |
| `/inquiry` | Public inquiry form |
| `/admin/login` | Admin sign in |
| `/admin/dashboard` | Admin overview |
| `/admin/inquiries` | Inquiry list |
| `/admin/executions` | Execution list and queue processing |
| `/admin/proposals` | Proposal review, edit, publish, reject |
| `/admin/settings` | Company rules, webhook setup, Telegram auth code |
| `/track` | Find all your proposals by email |
| `/track/<token>` | Private tracking page for one proposal |
| `/api/health` | Health check used by Render and uptime pings |

## Environment variables

Copy `.env.example` to `.env.local` for local work. On Render, add these in the service's **Environment** page or let the Blueprint prompt for them. Never commit `.env.local`.

### Required for the full flow

| Variable | Required | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | Yes | MongoDB Atlas connection string |
| `GROQ_API_KEY` | Yes | Groq API key used by the orchestrator |
| `GROQ_MODEL` | Optional | Groq model id. Default: `openai/gpt-oss-20b` |
| `APP_URL` | Yes | Public base URL, without a trailing slash. Used in tracking links and Telegram webhook setup |
| `ADMIN_PASSWORD` | Yes | Password for `/admin/login` |
| `ADMIN_SESSION_SECRET` | Yes | Signing secret for the admin session cookie. Use a long random value. Also derives the key that encrypts the tracking token copy for email lookup |
| `TRACKING_TOKEN_SECRET` | Optional | Separate key for the encrypted tracking token copy. Falls back to `ADMIN_SESSION_SECRET` |
| `TELEGRAM_PERSONAL_BOT_TOKEN` | Yes for Telegram | Token for the single Telegram bot |
| `TELEGRAM_PERSONAL_WEBHOOK_SECRET` | Strongly recommended | Telegram webhook secret. The webhook checks `X-Telegram-Bot-Api-Secret-Token` |
| `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` | Optional | Bot username without `@`, used by the landing page demo link |
| `TELEGRAM_ADMIN_USER_IDS` | Optional | Comma-separated numeric Telegram user ids that are always admin |
| `TELEGRAM_AUTH_CODE` | Optional fallback | Static `/auth` code. Dashboard-generated codes are preferred |
| `CRON_SECRET` | Optional | Protects `/api/jobs/process` when you call it manually or from an external scheduler |
| `JOB_SECRET` | Optional | Alternate bearer secret accepted by `/api/jobs/process` |
| `RECOVERY_INTERVAL_MS` | Optional | Internal recovery interval in milliseconds. Default: `300000` (5 minutes). Minimum: `60000` |

### Generate secrets

Use one random value for each secret. Do not reuse values.

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Environment notes

- If `ADMIN_SESSION_SECRET` is missing, the code falls back to `ADMIN_PASSWORD`, then to an insecure development value. Always set it in production.
- If `GROQ_API_KEY` is missing, inquiries still save, but executions fail with a clear configuration error.
- If `TELEGRAM_PERSONAL_WEBHOOK_SECRET` is empty, the Telegram webhook does not verify the secret header. Set it in production.
- `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` sets the landing page bot link. If it is missing, the app asks Telegram `getMe` with `TELEGRAM_PERSONAL_BOT_TOKEN` to find the bot username.
- `TELEGRAM_AUTH_CODE` is only a fallback. A dashboard-generated code takes priority and disables the fallback while it exists.
- `APP_URL` must be the public Render URL, for example `https://deski.onrender.com`.
- Keep `ADMIN_SESSION_SECRET` (or `TRACKING_TOKEN_SECRET`) stable. The email lookup decrypts stored tracking links with this key. If the key changes, old tracking links still work but email lookup cannot show them.

## Deploying on Render

Render free web services can run this Next.js app. The app keeps its HTTP server process, so the in-process recovery loop works without an external job scheduler. A free uptime monitor keeps the service awake.

### Render free plan limits

- A free web service spins down after **15 minutes without inbound traffic**.
- The next request wakes it in about **1 minute**.
- Free instances have 512 MB RAM, 0.1 CPU, and an ephemeral filesystem.
- Render gives 750 free instance hours per workspace each month.
- Render may restart a free service at any time.
- Background workers and cron jobs are not free on Render.
- The free plan is suitable for a demo or low-traffic single-user stage. It is not a production guarantee.

The 15-minute limit is only the idle sleep timer. It does not stop an execution that is already running. One proposal execution uses two Groq calls and normally finishes in seconds to a couple of minutes. A keep-alive ping prevents the idle sleep.

### Option A: Deploy with `render.yaml`

The repository includes `render.yaml` with the build command, start command, health check path, and required environment keys.

1. Push this project to GitHub, GitLab, or Bitbucket.
2. In Render, choose **New → Blueprint** and connect the repository.
3. Apply the Blueprint. Render creates one free web service named `deski`.
4. Enter the required environment values when prompted.
5. After Render creates the service, open its **Environment** page and set `APP_URL` to the public URL, for example `https://deski.onrender.com`.
6. Save the change and wait for the service to restart.

### Option B: Create the web service manually

1. Push this project to a Git provider.
2. In Render, choose **New → Web Service** and connect the repository.
3. Use these settings:
   - Runtime: **Node**
   - Plan: **Free**
   - Build command: `npm install && npm run build`
   - Start command: `npm run start`
   - Health check path: `/api/health`
   - Node version: 22 (add `NODE_VERSION=22` as an environment variable)
4. Add the environment values listed below.
5. Deploy.

### Add environment variables on Render

Add these in the service's **Environment** page. Render injects `PORT`; `npm run start` uses it.

Required for the full flow:

```text
MONGODB_URI
GROQ_API_KEY
GROQ_MODEL
APP_URL
ADMIN_PASSWORD
ADMIN_SESSION_SECRET
TELEGRAM_PERSONAL_BOT_TOKEN
TELEGRAM_PERSONAL_WEBHOOK_SECRET
```

Optional:

```text
NEXT_PUBLIC_TELEGRAM_BOT_USERNAME
TELEGRAM_ADMIN_USER_IDS
CRON_SECRET
JOB_SECRET
RECOVERY_INTERVAL_MS
```

### MongoDB Atlas access

1. Create an Atlas cluster and database user.
2. In Atlas **Network Access**, allow Render to connect. You can allow `0.0.0.0/0` for a quick start, or restrict it to your Render outbound IPs for tighter access.
3. Put the connection string in `MONGODB_URI`.

Do not use Render's free PostgreSQL for this app. The app uses MongoDB.

### After the first deploy

1. Open `https://<your-service>.onrender.com/api/health`. It should return `{"ok":true}`.
2. Open `/admin/login` and sign in with `ADMIN_PASSWORD`.
3. Open **Admin → Settings**.
4. Click **Register webhook**. The app calls Telegram `setWebhook` with `${APP_URL}/api/telegram/personal` and the webhook secret.
5. Click **Generate new auth code**. Copy the code.
6. Open your Telegram bot and send `/auth <code>`. You should receive an authorization confirmation.
7. Send `/whoami` to confirm your Telegram user id is authorized.
8. Send `/demo <brief>` or submit `/inquiry` to run a full test.
9. Open **Admin → Executions** and check stages, events, token usage, and status.

### Keep the free service awake

Use a free uptime monitor or cron service. UptimeRobot and cron-job.org are examples.

- Monitor URL: `https://<your-service>.onrender.com/api/health`
- Method: `GET` or `HEAD`
- Interval: every **10 minutes** (or every 5 minutes if your free monitor allows it)
- Expected response: HTTP `200`

A ping every 10 minutes resets Render's 15-minute idle timer. Do not ping every 15 minutes exactly, because small delays can let the service sleep.

If the service did sleep, the first ping wakes it. Waking takes about 1 minute, so set the monitor timeout above 60 seconds. A service that stays awake 24 hours uses about 720–744 of the 750 free instance hours each month. Keep only one free web service in the workspace.

Do not use a ping that sends the secret in the URL. Keep-alive only needs `/api/health`, which has no secret and does no database work.

### Manual job check

The internal recovery loop does not need HTTP calls. You can still call the job endpoint for testing:

```bash
# Should return 401 without a secret
curl -i https://<your-service>.onrender.com/api/jobs/process

# Should return 200 when CRON_SECRET or JOB_SECRET is set
curl -H "Authorization: Bearer <CRON_SECRET>" https://<your-service>.onrender.com/api/jobs/process
```

### Render limitations in this release

- **Idle spin-down:** Without a ping, the service sleeps after 15 minutes. A sleeping service cannot start or recover executions until it wakes.
- **Single instance:** The app assumes one web instance. The internal recovery timer and in-memory rate limiter are per process.
- **Restarts:** A free service can restart. Work that is running in memory may stop. The recovery loop recovers stale `processing` runs after 8 minutes once the server is awake.
- **In-memory rate limiting:** The rate limiter is stored in process memory. It works for one Render instance but is lost on restart.
- **Telegram webhook:** Telegram needs a public HTTPS URL. The Render URL is HTTPS by default.
- **Local files:** Render's filesystem is temporary. All persistent data is in MongoDB.
- **PDF fonts:** The PDF uses the standard Times Roman font. Unsupported characters and non-Latin text are replaced with ASCII text or `?`.

## Telegram bot commands

### Public commands

| Command | Result |
| --- | --- |
| `/start` | Shows help and available commands |
| `/help` | Same command help |
| `/demo <project brief>` | Starts the public proposal demo |
| `/whoami` | Shows the Telegram user id and admin status |

`/demo` accepts 20 to 4,000 characters. It is limited to 3 requests per Telegram user per 10 minutes.

### Admin commands

Admin access comes from `TELEGRAM_ADMIN_USER_IDS`, `/auth <code>`, or a database `TelegramAdmin` record.

| Command | Result |
| --- | --- |
| `/dashboard` | Shows counts for inquiries, executions, proposals, and decisions |
| `/inquiries` | Shows the latest 5 inquiries |
| `/runs` | Shows the latest 5 executions |
| `/proposal <id>` | Shows a proposal summary |
| `/approve <proposalId>` | Publishes a proposal |
| `/reject <proposalId> [reason]` | Rejects a proposal and marks the inquiry for revision |
| `/revise <proposalId> <changes>` | Sends the change request to the AI. A new proposal version is generated and sent for approval |
| `/pause` | Pauses autonomous publishing |
| `/resume` | Resumes autonomous publishing |
| `/retry <executionId>` | Requeues a failed execution |
| `/revoke <telegramUserId>` | Revokes a Telegram admin |
| `/auth <code>` | Authorizes the sender as a Telegram admin |
| `/whoami` | Shows authorization status |

`/revoke` is available to authorized Telegram admins. It does not remove ids from the static `TELEGRAM_ADMIN_USER_IDS` allowlist.

The `/auth` code is valid for 24 hours, is single-use, and is stored only as a hash. Generating a new code replaces the old one.

## API overview

| Route | Method | Access |
| --- | --- | --- |
| `/api/health` | `GET`, `HEAD` | Public, no database work |
| `/api/inquiries` | `POST` | Public, rate-limited by IP |
| `/api/track/[token]` | `GET` | Public, requires the private token |
| `/api/track/lookup` | `POST` | Public, rate-limited by IP. Lists proposals for an email |
| `/api/proposals/[id]` | `GET` | Admin session or valid tracking token for a published proposal |
| `/api/proposals/[id]/respond` | `POST` | Public, requires the private token. `revision_requested` starts an AI revision |
| `/api/proposals/[id]/pdf` | `GET` | Admin session or valid tracking token for a published proposal |
| `/api/telegram/personal` | `POST` | Telegram webhook |
| `/api/telegram/setup` | `POST`, `DELETE` | Admin session |
| `/api/jobs/process` | `GET`, `POST` | Bearer job or cron secret |
| `/api/admin/login` | `POST` | Public, rate-limited by IP |
| `/api/admin/logout` | `POST` | Admin session cookie |
| `/api/admin/stats` | `GET` | Admin session |
| `/api/admin/inquiries` | `GET` | Admin session |
| `/api/admin/inquiries/[id]` | `GET` | Admin session |
| `/api/admin/executions` | `GET` | Admin session |
| `/api/admin/executions/[id]` | `GET` | Admin session |
| `/api/admin/executions/[id]/retry` | `POST` | Admin session |
| `/api/admin/executions/process` | `POST` | Admin session |
| `/api/admin/proposals` | `GET` | Admin session |
| `/api/admin/proposals/[id]` | `GET`, `PATCH` | Admin session |
| `/api/admin/proposals/[id]/publish` | `POST` | Admin session |
| `/api/admin/proposals/[id]/revise` | `POST` | Admin session. Sends change instructions to the AI |
| `/api/admin/proposals/[id]/reject` | `POST` | Admin session |
| `/api/admin/settings` | `GET`, `PUT` | Admin session |
| `/api/admin/telegram-auth` | `GET`, `POST`, `DELETE` | Admin session |

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the local development server |
| `npm run build` | Build for production |
| `npm run start` | Serve the production build |
| `npm run typecheck` | Run TypeScript checks |
| `npm run lint` | Run ESLint |
| `npm test` | Run pricing, timeline, and decision engine tests |

## Security notes

- API keys, bot tokens, and session secrets stay in server environment variables. They are not sent to browser code.
- Admin sessions use an HTTP-only, same-site cookie signed with `ADMIN_SESSION_SECRET`.
- Admin API routes verify the signed session on the server. Middleware only redirects missing cookies to the login page.
- Tracking tokens are stored as SHA-256 hashes. An encrypted copy is stored for email lookup, and the email lookup is rate-limited by IP.
- Telegram auth codes are stored as hashes, expire after 24 hours, and are single-use.
- Telegram admin commands check authorization on the server.
- Public endpoints validate input with Zod.
- Model output is validated with Zod before it is stored or rendered.
- HTML output is escaped before rendering.
- Proposal HTML is displayed inside an iframe.
- Audit events record admin and Telegram actions.

## Known limitations of this release

- Single company workspace only.
- No user accounts, workspaces, roles, or workspace switching.
- One shared admin password.
- One global set of company settings, pricing rules, and autonomy rules.
- One global Telegram bot.
- No bring-your-own-key support; the server uses one `GROQ_API_KEY`.
- In-memory rate limiting, not shared across multiple processes.
- No dedicated background worker; execution starts with `after()`, and the in-process loop recovers stale runs.
- On Render free, the service sleeps without a keep-alive ping.
- No email sending. Email lookup at `/track` lists proposals for an email instead of emailing links.
- Inquiries created before encrypted tracking token storage have no email-lookup link. Their original tracking link still works.
- No billing or subscriptions.

## License

Deski is licensed under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for attribution. The license text is served at `/LICENSE.txt`.
