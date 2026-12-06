# FieldNote — Prototype PRD (Build with Gemini)

2026-12-05 · @Tammana Thakur Sameer Shetty

## 1. Goal and demo story

Build a phone-first FieldNote prototype that reviewers can open from a link and use with their voice, live on Google Cloud, by **Sunday 6 December 2026, 11:59 PM IST** (Hack2skill reminder mails of 4 and 5 Dec).

**The one-sentence demo:** a technician says one mixed Telugu-English sentence, and FieldNote updates the job ticket, deducts the part from toolbox stock, drafts the invoice, reads it back for a yes and sends the customer a WhatsApp summary.

**What this prototype must also prove**, because the judges asked for it in the shortlist mail (4 Dec):

- **Offline queuing** for low-signal homes and basements.
- **Noisy Telugu/Hindi barge-in**, tested and shown with results.
- **Clear per-job unit economics**, computed from real usage and shown in the app.

**Demo story (used for the video and the reviewer path):** Ravi, an AC technician on Toolbox 3 in Gajuwaka, finishes Job #2041. He says "Gas leak undi, capacitor replace chesanu, toolbox nunchi oka capacitor teesukunna. Bill pampu." FieldNote reads back "1 capacitor, total ₹850. Shall I send the bill?". Ravi cuts in with a 10% repeat-customer discount, which goes to the supervisor as an approve-or-reject card. The supervisor approves, the agent tells Ravi by voice, and the bill goes out at ₹765. Ravi's next job is in a basement with no signal: he records a note, it waits in the queue, and it syncs and closes when he walks back up. The economics screen shows what that job cost to process.

**Out of scope for this build:** a native Android app, real payments, real SMS, multi-tenant auth and Gemini Enterprise registration (all listed as stretch or later in section 3).

## 2. Users and the core flow

Two users, one link: the technician uses the phone view, the supervisor uses the same app at `/supervisor`.

| User | Where | What they need |
|---|---|---|
| Technician (Ravi, Toolbox 3) | Phone browser, installed as a PWA | Close a job's paperwork by talking, hands busy, in Telugu, Hindi, English or a mix |
| Supervisor (Gajuwaka team lead) | Laptop or phone, `/supervisor` | Approve or reject discounts, warranty claims and over-limit bills; see per-job cost |
| Customer | Public invoice link, opened from WhatsApp | A clear bill and a one-line summary of the work |

**Core flow (the five steps from the deck, made concrete):**

1. **Speak.** Ravi opens Job #2041 and taps the big mic once. The app opens a Gemini Live session and streams 16 kHz audio. The agent greets him: "Hi Ravi, what did you fix on this job?"
2. **Understand.** Gemini hears the mixed-language sentence through the noise and calls `propose_close_out` with fault, work done, parts and time.
3. **Confirm.** The server matches "capacitor" to the catalogue, computes the bill and returns a short read-back. The agent says it aloud and the app shows the same card: "1 capacitor · Total ₹850. Shall I send the bill?"
4. **Act.** On a spoken yes (or a tap on Yes), the agent calls `commit_close_out`: the ticket updates, toolbox stock drops by one and the invoice is created. Then `send_invoice` returns a WhatsApp link with the summary.
5. **Escalate or close.** A discount over 5%, any warranty claim or a bill over ₹5,000 pauses the job and calls `request_approval`. The supervisor's tap comes back to the live session and the agent speaks the decision.

**Exceptions inside the flow:**

- **Interrupts and corrections:** Ravi can cut in at any time ("No, two capacitors"); playback stops at once and the agent re-proposes.
- **Unclear speech:** the agent asks one short question, never guesses a part, quantity or amount.
- **No signal:** the app records the note locally, queues it and processes it when back online (section 7).
- **Part not in the catalogue or toolbox:** the read-back says so and the job is flagged for the supervisor (stock-out lookup is stretch).

## 3. Scope for this prototype

Build in this order and do not start a tier until the one above it works end to end on a real phone.

**Tier 1: the core flow (must have, build first)**

- M1. Seeded data in Firestore: 1 technician, 1 toolbox, 4 jobs, 8 catalogue parts, 1 supervisor.
- M2. Live voice session from the browser: mic in, agent voice out, live transcripts both ways, barge-in stops playback instantly.
- M3. Tool calls `propose_close_out` → spoken read-back → `commit_close_out` updates ticket, toolbox stock and invoice in one transaction.
- M4. Close-out summary screen (deck slide 6, middle phone) with the "four updates" ticks.
- M5. Public invoice page and a WhatsApp click-to-send link with the summary.
- M6. Deployed on Cloud Run with a link that works on a reviewer's phone and laptop.

**Tier 2: what the judges asked for (must have, build second)**

- M7. Supervisor approvals at `/supervisor`: discount request card, Approve or Reject, decision spoken back into the live session.
- M8. Offline queue: record a voice note with no signal, keep it in IndexedDB, show it queued, process it and sync when back online. A "Offline mode" switch fakes no signal for the demo.
- M9. Per-job unit economics: measured audio seconds and tokens per job, cost in ₹ at paid rates, shown on the close-out screen and an Economics tab.
- M10. Field test log: a screen that records noisy Telugu/Hindi barge-in test runs and their results.

**Tier 3: stretch (only if Tier 1 and 2 are solid by Sunday 3 PM)**

- S1. "Ask the manual": `lookup_manual` tool over 3 seeded manual snippets (error codes E4, E5, F1).
- S2. Stock-out: part not in toolbox → nearest store that has it and a stock request.
- S3. Approval card plays the technician's own 3-second audio clip.
- S4. Wrap the PWA as an Android app (Trusted Web Activity) to match the deck's Android plan.
- S5. Register the agent in Gemini Enterprise, if the account has access.

**Recommendation (mine, not from the deck):** build the technician app as a mobile-first web app (PWA) rather than native Kotlin. Reviewers must be able to try it from a link, and one Next.js codebase covers technician, supervisor and customer views in a day. Say in the brief that the Android app is the production path.

## 4. Screens and UX

The app copies the deck's wireframes (slide 6): white cards, pastel blue surfaces, one strong blue, green for done. The signature element is a breathing voice ring and a "four updates" strip that ticks Ticket, Stock, Invoice and Customer as each write lands.

**Design tokens (taken from the deck's slide 6 colours and font):**

| Token | Value | Use |
|---|---|---|
| `--paper` | #FFFFFF | Page and cards |
| `--mist` | #F5F7FF | App background behind cards |
| `--pastel` | #EDF0FF / #DBE8FF | Agent bubbles, chips, read-back card |
| `--signal` | #3370F7 | Mic button, primary actions, links |
| `--signal-soft` | #6B9EFF | Voice ring glow, progress |
| `--ink` | #0F0F17 | Text |
| `--muted` | #737A8F | Secondary text, timestamps |
| `--done` | #21A861 on #E3F7EB | Ticks, "Ready to close" |
| `--offline` | #B26A00 on #FFF1D6 | Offline banner and queued items (my addition, not in the deck) |

Type: **Poppins** (deck font) for UI and numbers; **Noto Sans Telugu** and **Noto Sans Devanagari** as fallbacks so transcripts in Telugu and Hindi script render cleanly. Radius 20 px on cards, 999 px on chips. Motion: 180 ms ease-out on ticks; the voice ring scales with mic level (RMS) at 60 fps and stops instantly on barge-in.

**Screens:**

1. **Today** (`/`): greeting, team and toolbox chip ("Toolbox 3 · Gajuwaka"), job cards (number, appliance, area, status chip), offline banner when queued items exist.
2. **Live job** (`/job/[id]`): header "Job #2041 · Split AC · Gajuwaka"; status pill "● Listening…"; agent's opening line in a pastel bubble; live transcript (technician right, agent left, in the script spoken); a 96 px mic button with the voice ring; the four-updates strip pinned above it.
3. **Read-back card** (bottom sheet on the live job): "1 capacitor · Total ₹850 — Shall I send the bill?" with **Yes, send** and **Edit**. A spoken yes and a tap do the same thing.
4. **Close-out** (`/job/[id]/done`): "✓ Ready to close"; rows Fault, Work, Parts, Toolbox stock, Approval; Total ₹850; "Invoice and WhatsApp summary ready"; "▶ Built from 42 sec of voice"; a cost chip "Processed for ₹2.65" that opens the economics breakdown; buttons **Send bill & close job** and **Edit details**.
5. **Queue sheet**: list of offline notes and pending writes, each with status (Waiting for signal, Syncing, Synced, Needs review) and a Retry button.
6. **Supervisor approvals** (`/supervisor`): header "Approvals 2 · Today · Gajuwaka team"; cards with type (DISCOUNT REQUEST), "Ravi · Job #2041", "Split AC · repeat customer", "₹850 → ₹765", the reason quote "Repeat customer, 10% off", **Approve** and **Reject**; a waiting timer; footer "Ravi hears your decision by voice. Every approval is logged with its transcript."
7. **Economics** (`/supervisor/economics`): per-job cost table and totals (section 10).
8. **Field tests** (`/supervisor/tests`): the barge-in and noise test log (section 12, M10).
9. **Customer invoice** (`/i/[token]`): business name, job number, line items, discount, total, work summary in English plus one line in the technician's language; printable.

**UX rules:** every write is read back before it commits; nothing needs typing to finish a job; tap targets at least 56 px; the transcript never blocks the mic button; errors are spoken and shown in one plain line.

## 5. Voice pipeline

The phone talks straight to the Gemini Live API over a WebSocket, using a short-lived token minted by our server; tool calls come back to the phone, which calls our API. This drops the separate voice gateway from the deck's architecture and saves a day (my recommendation).

**Model:** `gemini-3.8-live` (stable; Gemini API docs, checked 5 Dec 2026). Free of charge on the free tier; paid rates are $0.005 per minute of audio in and $0.018 per minute of audio out. Fallback: `gemini-3.1-flash-live-preview` (preview, synchronous tool calls, same audio rates). Hindi (hi-IN) and Telugu (te-IN) are in the Live API's audio language table.

**Pipeline, step by step:**

1. Phone calls `POST /api/live-token` with the job id. The server uses the Gemini API key to create an **ephemeral token** (`client.authTokens.create`), `uses: 1`, new session within 1 minute, messages for 30 minutes, with `liveConnectConstraints` locking the model, tools and system instruction. The API key never reaches the browser.
2. Phone connects with `new GoogleGenAI({ apiKey: token.name })` then `ai.live.connect(...)` (API version v1beta).
3. Mic capture: `getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })` → an AudioWorklet downsamples to **16 kHz, 16-bit PCM, little-endian**, 40 ms chunks → `session.sendRealtimeInput({ audio: { data, mimeType: 'audio/pcm;rate=16000' } })`.
4. First message after connect: `sendClientContent` with the job context (customer, appliance, toolbox stock for likely parts, discount limit) so the agent can greet Ravi by name.
5. Playback: model audio arrives as **24 kHz PCM**; queue it into an AudioContext at 24 kHz with a 120 ms jitter buffer.
6. Transcripts: enable `inputAudioTranscription` and `outputAudioTranscription`; render both live and save them to the job's transcript.
7. Tool calls: on `toolCall`, run the matching API route and answer with `sendToolResponse`. All write tools are declared **BLOCKING**, so the agent waits for the result before speaking the read-back (3.8 Live defaults to non-blocking).

**Barge-in:** keep automatic voice activity detection on. When a server message has `serverContent.interrupted`, stop every playing source node and clear the queue within one audio frame. Tuning for noisy sites, starting values: `startOfSpeechSensitivity: LOW` (fans and compressors should not trigger it), `endOfSpeechSensitivity: HIGH`, `prefixPaddingMs: 200`, `silenceDurationMs: 600`. On a phone speaker the agent can hear itself; echo cancellation usually handles it, and earphones fix it for the video.

**Language handling:** do not force a language code. The system instruction tells the agent to answer in the language mix the technician used, keep part names and numbers in English digits on screen, and say amounts in the technician's language.

**Session lifetime and cost guard:** open the session on the mic tap; close it 20 seconds after the last speech or right after the job commits; hard cap 3 minutes per job (setting). Enable `sessionResumption` and `contextWindowCompression` so a dropped connection resumes; Live connections end after about 10 minutes anyway.

**System instruction (paste as is, edit names):**

```text
You are FieldNote, a hands-free paperwork co-pilot for home-appliance technicians in Andhra Pradesh and Telangana.
The technician is working with both hands busy. Keep every reply under 2 short sentences.
Reply in the same language mix the technician uses (Telugu, Hindi, English or code-switched). Say amounts in rupees.
Your job: turn what they say into a closed job. Extract fault, work done, parts with quantities, time spent, and any discount or warranty claim.
Always call propose_close_out first. Read back only the parts, quantities and total, then ask for a yes.
Only call commit_close_out after a clear spoken yes. If they correct you, call propose_close_out again.
If a part, quantity or amount is unclear, ask exactly one short question. Never guess.
If propose_close_out says needs_approval, tell them it is going to the supervisor, call request_approval with their own words as the reason, and wait.
After commit, call send_invoice and say the bill is sent.
Never invent parts, prices or customer details. Prices come only from tool results.
```

## 6. Extraction schema and tools

One shape, `CloseOutDraft`, carries everything a spoken update produces; the live agent fills it through tool arguments and the offline path fills the same shape with structured output. Writes happen in two steps, propose then commit, so nothing changes until the technician says yes.

**Tools declared to the Live session:**

| Tool | Behavior | Does | Returns |
|---|---|---|---|
| `propose_close_out` | BLOCKING | Validates, matches parts to catalogue and toolbox, prices the bill, checks guardrails. Writes only a draft. | `draft_id`, `readback`, `total_inr`, `needs_approval`, `approval_reason`, `unmatched_parts` |
| `commit_close_out` | BLOCKING | In one Firestore transaction: job fields + status, stock ledger rows, toolbox stock, invoice. Idempotent on `draft_id`. | `invoice_id`, `invoice_url`, `stock_after` |
| `request_approval` | BLOCKING | Creates an approval card for the supervisor; job status `awaiting_approval`. | `approval_id` |
| `send_invoice` | BLOCKING | Marks invoice sent, builds the WhatsApp text and link. | `whatsapp_url`, `summary_text` |
| `lookup_manual` (stretch) | BLOCKING | Keyword search over seeded manual snippets. | `answer_snippets[]` |

**Arguments, as TypeScript (convert to the SDK's ****`functionDeclarations`**** with JSON Schema):**

```ts
type ProposeCloseOut = {
  job_id: string;                 // e.g. "2041"
  fault: string;                  // English, short: "Gas leak"
  work_done: string;              // English, short: "Capacitor replaced"
  parts: { spoken_name: string; qty: number }[];   // as heard: "capacitor", "fan motor"
  time_spent_min?: number;
  labour_charge_inr?: number;     // only if the technician said one; else server default
  discount_pct?: number;          // 0-100, only if said
  discount_reason_quote?: string; // their words, original language
  warranty_claim?: boolean;
  language_mix: ("te" | "hi" | "en")[];
  confidence: "high" | "low";     // low = agent must ask one question first
};

type CommitCloseOut = { draft_id: string; yes_quote: string };  // e.g. "Haa, pampu"

type RequestApproval = {
  draft_id: string;
  type: "discount" | "warranty" | "over_limit" | "stock_out";
  reason_quote: string;           // technician's own words
};

type SendInvoice = { invoice_id: string; channel: "whatsapp" | "sms" };
```

**Server rules inside ****`propose_close_out`****:**

- Part matching: lowercase, strip, match against each catalogue item's `aliases` (English, Telugu and Hindi spoken forms, e.g. "capacitor", "కెపాసిటర్", "कैपेसिटर"); if more than one item matches, return them in `unmatched_parts` with options so the agent asks which.
- Stock check: if toolbox qty is less than asked, set `needs_approval` with type `stock_out`.
- Pricing: line total = unit price × qty; labour default by appliance (AC ₹400); prices are GST-inclusive in the demo.
- Guardrails: discount over 5%, any warranty claim, or total over ₹5,000 → `needs_approval: true`.
- Read-back text: "1 capacitor · Total ₹850" (parts and total only).

**Offline extraction (same shape):** a queued audio note goes to `gemini-3.5-flash` through `POST /api/process-note` with the audio inline and a response schema equal to `ProposeCloseOut` minus `job_id`. The result becomes a draft that waits for one tap, because there is no live voice confirmation after the fact.

## 7. Offline queue

With no signal the live agent cannot run, so FieldNote switches to record-now, process-later: the note and every pending write sit in IndexedDB and sync, exactly once, when the phone is back online.

**Detecting no signal:** treat the phone as offline when any of these is true: `navigator.onLine` is false, a `GET /api/health` ping (every 10 s, 3 s timeout) fails twice, or the Live WebSocket closes with an error. **Offline mode** (a switch in the Today screen's menu) forces offline so the demo can show it without airplane mode.

**What happens offline:**

1. The mic button turns amber and reads "Record note"; tap to start, tap to stop (max 90 s).
2. MediaRecorder saves the audio (`audio/webm;codecs=opus`) to IndexedDB table `voiceNotes` with job id and timestamp.
3. The job card shows "Saved offline · waiting for signal"; the banner shows the queue count.
4. Toolbox stock and job status are not changed yet, so nothing is double counted.

**When the signal comes back:**

1. The sync worker runs on the `online` event, on a successful health ping and every 15 s while the queue is not empty.
2. Each voice note goes to `POST /api/process-note` (section 6), which returns a draft. The app shows the draft card: "From your basement note: 1 relay · Total ₹620 · Confirm?" One tap commits through the same `commit_close_out`.
3. Writes that failed mid-way (for example `commit_close_out` timing out) go to the `outbox` table and replay with the same idempotency key.

**IndexedDB tables (Dexie):**

| Table | Key | Fields |
|---|---|---|
| `voiceNotes` | `id` (uuid) | `jobId`, `blob`, `mime`, `durationSec`, `recordedAt`, `status` (queued, uploading, drafted, committed, failed), `attempts`, `lastError` |
| `outbox` | `idempotencyKey` | `type` (commit, approval, sendInvoice), `payload`, `createdAt`, `attempts`, `nextAttemptAt` |
| `cache` | `key` | Last known jobs, toolbox stock and catalogue, so screens work offline |

**Exactly-once rule:** the server stores each idempotency key in `ops/{key}` inside the same transaction as the write; a repeat key returns the first result without writing again. Retries back off 2 s, 4 s, 8 s up to 60 s. After 5 failures the item shows **Needs review** with a Retry button.

**Conflict rule:** if stock went below zero because two jobs used the last part, the commit still succeeds and raises a `stock_out` approval for the supervisor.

## 8. Data model

Firestore in Native mode, region `asia-south1` (Mumbai), twelve collections. The browser never touches Firestore: all reads and writes go through server API routes with the Admin SDK, and screens poll every 2 seconds for jobs, approvals and toolbox stock. A `DataStore` interface with two implementations, Firestore and in-memory (seeded on boot), lets the app run locally with no credentials and gives a fallback if Firestore setup stalls.

| Collection | Key fields |
|---|---|
| `technicians/{id}` | `name`, `phoneMasked`, `toolboxId`, `team`, `languages[]` |
| `toolboxes/{toolboxId}` | `name` ("Toolbox 3"), `stock` map `{sku: qty}`, `updatedAt` |
| `catalogue/{sku}` | `name`, `aliases[]` (en/te/hi spoken forms), `unitPriceInr`, `applianceTypes[]` |
| `customers/{id}` | `name`, `phoneMasked`, `area`, `isRepeat` |
| `jobs/{jobId}` | `number`, `customerId`, `technicianId`, `appliance {type, brand, model}`, `area`, `status` (assigned, in_progress, awaiting_approval, ready_to_close, closed), `fault`, `workDone`, `timeSpentMin`, `partsUsed[] {sku, qty, unitPriceInr}`, `draft` (latest `CloseOutDraft` + `draftId`), `invoiceId`, `transcript[] {role, text, at}`, `metrics` (section 10), `source` (live or offline_note), `createdAt`, `closedAt` |
| `invoices/{id}` | `jobId`, `publicToken`, `lineItems[]`, `labourInr`, `discountPct`, `discountApprovalId`, `totalInr`, `status` (draft, sent), `summaryEn`, `summaryLocal`, `sentVia`, `sentAt` |
| `approvals/{id}` | `jobId`, `draftId`, `type`, `beforeInr`, `afterInr`, `reasonQuote`, `status` (pending, approved, rejected), `decidedBy`, `decidedAt`, `createdAt` |
| `stockLedger/{id}` | `toolboxId`, `sku`, `delta`, `jobId`, `idempotencyKey`, `at` |
| `events/{id}` | Audit log: `jobId`, `action`, `payload`, `transcriptExcerpt`, `at` |
| `ops/{idempotencyKey}` | `result`, `at` (exactly-once guard) |
| `fieldTests/{id}` | `phrase`, `language`, `noise`, `bargeInStopMs`, `fieldsCorrect`, `notes`, `at` |
| `settings/economics` | Rates and assumptions (section 10) |

Job status moves: assigned → in_progress (session opens) → awaiting_approval (if needed) → ready_to_close (committed) → closed (invoice sent).

## 9. Stack, Google Cloud and deploy

One Next.js app on Cloud Run in Mumbai, Firestore for data, Secret Manager for the Gemini key, and the Gemini API (AI Studio key, free tier) for Live and for offline extraction. Everything below is my recommendation except the parts named in the deck (Cloud Run, Firestore, Gemini Live, Cloud Logging).

| Layer | Choice | Why |
|---|---|---|
| App | Next.js (latest, App Router), TypeScript, `output: 'standalone'` | Technician, supervisor and invoice views plus API routes in one deploy |
| UI | Tailwind CSS, Motion, Poppins + Noto Sans Telugu/Devanagari via `next/font` | Fast to build the deck's look |
| Voice | `@google/genai` (browser Live client + server token minting), AudioWorklet | Direct phone ↔ Gemini audio, no gateway |
| Offline | Dexie (IndexedDB), a hand-written service worker caching the app shell | Queue survives reloads |
| Validation | zod for tool arguments and API bodies | Reject bad tool calls with a clear error the agent can recover from |
| Data | Firestore (Admin SDK) behind a `DataStore` interface; in-memory fallback | See section 8 |
| Hosting | Cloud Run, `asia-south1`, min 0, max 3 instances, 512 MiB | Scales to zero between demos |
| Secrets | Secret Manager: `gemini-api-key` | Key stays server-side |
| Logs | Cloud Logging, one structured line per tool call and per session end (`jobId`, `audioInSec`, `audioOutSec`, `tokens`, `latencyMs`) | Feeds the economics numbers |

**Environment variables:** `GEMINI_API_KEY`, `GOOGLE_CLOUD_PROJECT`, `DATA_BACKEND` (`firestore` or `memory`), `LIVE_MODEL` (default `gemini-3.8-live`), `NOTE_MODEL` (default `gemini-3.5-flash`), `PUBLIC_BASE_URL`, `SUPERVISOR_PIN` (4 digits, gates `/supervisor` for the demo).

**Deploy steps (Cloud Shell or local gcloud):**

```bash
export PROJECT_ID=fieldnote-cookie   # your project id
gcloud config set project $PROJECT_ID
gcloud services enable run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com firestore.googleapis.com secretmanager.googleapis.com
gcloud firestore databases create --location=asia-south1
printf "%s" "$GEMINI_API_KEY" | gcloud secrets create gemini-api-key --data-file=-
PN=$(gcloud projects describe $PROJECT_ID --format='value(projectNumber)')
SA=$PN-compute@developer.gserviceaccount.com
gcloud projects add-iam-policy-binding $PROJECT_ID --member=serviceAccount:$SA --role=roles/datastore.user
gcloud projects add-iam-policy-binding $PROJECT_ID --member=serviceAccount:$SA --role=roles/secretmanager.secretAccessor
npm run seed   # writes demo data to Firestore (uses your gcloud login)
gcloud run deploy fieldnote --source . --region asia-south1 --allow-unauthenticated \
  --min-instances 0 --max-instances 3 --memory 512Mi \
  --set-secrets GEMINI_API_KEY=gemini-api-key:latest \
  --set-env-vars DATA_BACKEND=firestore,LIVE_MODEL=gemini-3.8-live,NOTE_MODEL=gemini-3.5-flash
```

Then set `PUBLIC_BASE_URL` to the Cloud Run URL with `gcloud run services update fieldnote --update-env-vars ...`, open it on a phone over HTTPS (the mic needs HTTPS) and run the reviewer path in section 12.

**Billing risk, decide by Saturday 8 PM:** Cloud Run needs an active billing account. Google Cloud wrote today (5 Dec, about 4:20 PM IST) that it needs more documents to verify the account, or access may be lost. The $100 credit only applies once billing is active. If verification is not through by Saturday night, use **Plan B**: deploy the same app to Vercel's free tier with `DATA_BACKEND=memory` (or Firestore if it is already working), keep the Gemini API key on the free tier, and say in the brief that production runs on Cloud Run. The Gemini free tier needs no billing.

## 10. Per-job unit economics

A typical live job should cost about **₹2.65 to process at paid rates**, against about ₹4.80 of subscription revenue per job, so the app shows a positive margin from measured numbers, not guesses. The demo itself runs on the free tier, so the app labels every figure "at paid rates".

**Rates (Gemini API pricing page, checked 5 Dec 2026), stored in ****`settings/economics`****:**

- `gemini-3.8-live`: audio in $0.005/min, audio out $0.018/min, text in $0.75 per 1M tokens, text out $4.50 per 1M tokens.
- `gemini-3.5-flash` (offline notes): $1.50 per 1M input tokens, $9.00 per 1M output tokens; audio counts about 32 tokens per second (approximate).
- Exchange rate: **₹88 per US dollar, my assumption**; editable in settings, check it on the day.

**Formula (per job):**

```latex
\text{cost}_{\text{INR}} = \big(0.005\,m_{in} + 0.018\,m_{out} + 0.75\,\tfrac{t_{in}}{10^6} + 4.50\,\tfrac{t_{out}}{10^6} + c_{note}\big)\times FX + c_{infra} + c_{msg}
```

where m_in and m_out are minutes of audio streamed in and played out, t_in and t_out are text and tool tokens, c_note is the offline-note model cost, c_infra is Cloud Run plus Firestore per job (₹0.05, assumption), and c_msg is messaging (₹0 with WhatsApp click-to-send).

**Worked example, one live job (assumed usage):**

| Item | Usage | Cost |
|---|---|---|
| Audio in (session open) | 2.5 min | ₹1.10 |
| Audio out (agent speaking) | 0.7 min | ₹1.11 |
| Text and tool tokens | 3,000 in, 500 out | ₹0.40 |
| Cloud Run + Firestore | per job | ₹0.05 |
| WhatsApp summary | click-to-send | ₹0.00 |
| **Total** |  | **₹2.65** |

An offline note of 60 seconds adds about ₹0.55 (about 2,400 input and 300 output tokens on `gemini-3.5-flash`).

**Value side (assumptions, all editable):** subscription ₹499 per technician per month; 4 jobs a day for 26 days = 104 jobs, so ₹4.80 revenue per job and about 45% gross margin. Paperwork drops from about 6 minutes typed to 1 minute spoken; at ₹120 an hour of technician time that is about ₹10 saved per job, before counting parts that used to go unbilled.

**How the app measures it:**

1. Audio in: the client adds the duration of every chunk it sends (`audioInSec`).
2. Audio out: the client adds samples received ÷ 24,000 (`audioOutSec`).
3. Tokens: read `usageMetadata` from Live server messages when present; otherwise estimate text at 4 characters per token and mark the figure "estimated".
4. On session end, `POST /api/jobs/[id]/metrics` stores them and the server computes `costInr` with the formula.

**Where it shows:** the close-out screen's chip "Processed for ₹2.65" opens a breakdown like the table above; `/supervisor/economics` lists every job (cost, audio seconds, source live or offline, time to close) with averages, and a projection card per technician per month next to the subscription price, with the margin.

## 11. Seed and demo data

All names, phone numbers and addresses are made up. `npm run seed` writes this to Firestore and the in-memory store loads the same file (`seed/demo.json`); `POST /api/demo/reset` (supervisor PIN) restores it between takes.

**People and toolbox:** technician **Ravi** (Toolbox 3, Gajuwaka team, speaks Telugu, Hindi, English); supervisor **Team lead, Gajuwaka**; business name on invoices **FieldNote Demo Services, Visakhapatnam**.

**Jobs:**

| Job | Customer | Appliance | Area | Status | Used in demo for |
|---|---|---|---|---|---|
| #2041 | S. Rao (repeat) | Split AC, 1.5 ton | Gajuwaka | assigned | Main live flow + discount approval |
| #2042 | K. Lakshmi | Refrigerator, double door | MVP Colony | assigned | Offline basement note |
| #2043 | P. Naidu | Washing machine, front load | Madhurawada | assigned | Spare job for reviewers |
| #2038 | A. Khan | Split AC, 1 ton | Gajuwaka | awaiting_approval | Pre-existing warranty claim card ("Waiting · 12 min") |

**Catalogue and Toolbox 3 stock:**

| SKU | Part | Spoken aliases (sample) | Price | Toolbox 3 qty |
|---|---|---|---|---|
| CAP-35-5 | AC run capacitor 35/5 µF | capacitor, కెపాసిటర్, कैपेसिटर | ₹450 | 4 |
| GAS-R32 | R32 gas top-up (per job) | gas, gas filling, గ్యాస్ | ₹1,800 | 3 |
| FAN-OD | Outdoor fan motor | fan motor, ఫాన్ మోటార్ | ₹2,400 | 1 |
| RELAY-FR | Fridge starter relay | relay, రిలే | ₹220 | 2 |
| THERM-FR | Fridge thermostat | thermostat, थर्मोस्टेट | ₹650 | 1 |
| DRAIN-WM | Washer drain pump | drain pump, డ్రెయిన్ పంప్ | ₹1,350 | 1 |
| BELT-WM | Washer drive belt | belt, बेल्ट | ₹380 | 0 |
| PCB-AC | AC indoor PCB | PCB, board, బోర్డ్ | ₹3,900 | 0 |

Labour defaults: AC ₹400, refrigerator ₹400, washing machine ₹350. So the main flow totals 1 × ₹450 + ₹400 = **₹850**, and 10% off gives **₹765**, matching the deck. The two zero-stock parts trigger the stock-out path.

**Scripted lines for the demo and the tests:**

1. Telugu-English (#2041): "Gas leak undi, capacitor replace chesanu. Toolbox nunchi oka capacitor teesukunna. Bill pampu."
2. Barge-in correction: while the agent reads back, "Aagu, aagu, repeat customer, padi percent discount ivvu." ("Wait, repeat customer, give 10 percent off.")
3. Hindi-English (#2043): "Drain pump kharab tha, naya lagaya, ek drain pump toolbox se liya. Bill bhej do."
4. Offline note (#2042): "Fridge cooling ledu, relay maarchanu, oka relay vaadanu, labour four hundred."
5. Unclear on purpose: "Two... no, take one capacitor... actually check stock." (agent must ask one question).

## 12. Acceptance criteria

Each feature is done only when its checks pass on a real Android phone in Chrome over the deployed HTTPS link, not only on localhost.

| ID | Feature | Done when |
|---|---|---|
| M1 | Seed data | `npm run seed` and `/api/demo/reset` produce exactly the jobs, parts and stock in section 11; Today shows 4 jobs. |
| M2 | Live voice | Mic tap to first agent audio under 2 s on 4G; agent greets Ravi by name; both transcripts appear within 1 s of speech; Telugu and Hindi script render without boxes. |
| M2b | Barge-in | Speaking over the agent stops its audio within 300 ms (measured from the `interrupted` message to playback stop, logged). |
| M3 | Propose → commit | Line 1 of section 11 produces the read-back "1 capacitor · Total ₹850"; nothing changes in Firestore before the yes; after "Haa, pampu" toolbox CAP-35-5 goes 4 → 3, job is ready_to_close, an invoice exists, one ledger row exists. Saying yes twice still writes once. |
| M3b | Corrections and unclear speech | Line 5 makes the agent ask one question and call no write tool; "No, two capacitors" re-proposes with qty 2. |
| M4 | Close-out screen | Matches deck slide 6 middle phone: Fault, Work, Parts, Toolbox stock, Approval, Total, voice seconds, two buttons; four-updates strip all ticked. |
| M5 | Invoice + WhatsApp | `/i/[token]` opens logged out and prints on one A4 page; the WhatsApp link opens with the summary and invoice link prefilled. |
| M6 | Deploy | The Cloud Run (or Plan B) URL loads in under 3 s on a phone and a laptop, mic permission works, no console errors. |
| M7 | Approvals | Line 2 creates a pending card on `/supervisor` within 3 s; Approve changes total to ₹765 and the agent says so in the same session within 3 s; Reject keeps ₹850 and the agent says so; both are in `events` with the reason quote. |
| M8 | Offline queue | With Offline mode on: recording line 4 saves a note, the banner shows "1 waiting", stock is unchanged. Turning it off processes the note within 15 s into a draft "1 relay · Total ₹620"; one tap commits; a page reload while queued loses nothing; replaying the same op does not double-deduct. Also passes with real airplane mode. |
| M9 | Unit economics | Every closed job has `audioInSec`, `audioOutSec`, tokens (or "estimated") and `costInr`; the chip and `/supervisor/economics` show them; changing the exchange rate in settings updates all figures. |
| M10 | Field test log | At least 12 runs recorded (protocol below) with results visible at `/supervisor/tests`. |

**Noise and barge-in test protocol (for M10 and the judges' ask):**

1. Phrases: lines 1, 2, 3 and 5 from section 11, each in two languages where natural (Telugu-English and Hindi-English).
2. Noise: (a) quiet room, (b) ceiling fan plus an AC outdoor-unit sound played from a second phone about 1 m away, (c) street traffic sound at the same distance.
3. For each run record: phrase, language, noise, whether the barge-in stopped playback, stop time in ms (from the app's log), whether parts, quantity and total were right, and one note.
4. Pass bar: at least 10 of 12 runs with correct fields and every barge-in stopping under 300 ms. Put the table and the one thing you changed after testing (for example the start-of-speech sensitivity) in the build journey.

**Reviewer path (put this at the top of the README and in the brief):** open the link on a phone → Job #2041 → tap the mic → say line 1 or any sentence about fixing the AC → say yes → open `/supervisor` (PIN in the README) on a laptop to approve a discount → open Economics.

## 13. Build plan (Saturday evening to Sunday night)

The plan fits about 20 working hours and leaves a 2-hour buffer before the 11:59 PM deadline; if a block runs over, cut from Tier 3, then M10's run count, never from Tier 1.

| When (IST) | Block | Done when |
|---|---|---|
| Sat 5:00–6:00 PM | Setup: repo, Next.js, Tailwind, fonts, tokens, `DataStore` with in-memory + seed, Gemini API key in `.env.local`. Upload the Cloud billing documents now. | `npm run dev` shows Today with 4 seeded jobs |
| Sat 6:00–9:00 PM | Voice core: `/api/live-token`, Live connect, AudioWorklet mic, 24 kHz playback, transcripts, barge-in flush | M2 and M2b pass on a phone via a tunnel or a first deploy |
| Sat 9:00 PM–12:30 AM | Tools: `propose_close_out`, `commit_close_out`, `send_invoice`, guardrails, read-back card, close-out screen, invoice page | M3, M3b, M4, M5 pass in memory mode |
| Sat 12:30–1:00 AM | Decide Cloud Run vs Plan B based on billing status; first deploy | M6 passes |
| Sun 8:30–11:00 AM | Firestore backend, seed to Firestore, supervisor approvals + spoken decision | M1, M7 pass on the deployed link |
| Sun 11:00 AM–1:30 PM | Offline queue: Dexie, Offline mode, record note, sync worker, `/api/process-note`, idempotency | M8 passes |
| Sun 1:30–3:00 PM | Unit economics: metrics capture, cost formula, chip, Economics tab, settings | M9 passes |
| Sun 3:00–4:30 PM | Field tests: run the 12-run protocol, tune VAD, log results; polish visuals | M10 passes |
| Sun 4:30–5:30 PM | Stretch only if everything above passes (S1 manual lookup first) | — |
| Sun 5:30–7:30 PM | Record and edit the demo video (section 16); README; public GitHub repo | Video link opens logged out |
| Sun 7:30–9:00 PM | Update the deck with prototype screenshots, test results and economics; export PDF; write brief and build journey | All six fields ready (section 15) |
| Sun 9:00–9:45 PM | Submit on the Hack2skill dashboard | Submission confirmation mail arrives |
| Sun 9:45–11:59 PM | Buffer | — |

**Rules for the coding agent:** commit after every passing check; keep `main` deployable; never block on a stretch item; when the Live API rejects a config field, read the error, check the current Live API docs and fix it rather than removing the feature.

## 14. Starter prompt for Claude Code

Export this doc as Markdown, save it in the new repo as `docs/PRD.md`, then paste the prompt below as your first message. Send the follow-up prompts one at a time as each tier passes.

```text
You are building FieldNote, a hackathon prototype due Sunday 6 Dec 2026, 11:59 PM IST.
Read docs/PRD.md fully before writing code. It is the source of truth: scope tiers (section 3), screens and design tokens (4), voice pipeline and system instruction (5), tool schemas and server rules (6), offline queue (7), data model (8), stack and deploy (9), unit economics (10), seed data (11), acceptance criteria (12), build plan (13).

What FieldNote is: a hands-free voice co-pilot for home-appliance technicians. The technician speaks once in mixed Telugu, Hindi or English; the Gemini Live agent proposes a close-out, reads it back, and on a spoken yes updates the job ticket, deducts toolbox stock, creates the invoice and prepares a WhatsApp summary. Risky steps go to a supervisor. It must also work offline (queue voice notes) and show per-job cost.

Stack (fixed): Next.js latest with App Router and TypeScript, output standalone; Tailwind CSS; Motion; Dexie; zod; @google/genai for the Live API in the browser (ephemeral tokens minted server-side) and for gemini-3.5-flash on the server; firebase-admin for Firestore behind a DataStore interface with an in-memory implementation seeded from seed/demo.json. Deploy target: Cloud Run asia-south1 via a Dockerfile.

Model ids come from env: LIVE_MODEL (default gemini-3.8-live), NOTE_MODEL (default gemini-3.5-flash). Live audio: 16 kHz 16-bit PCM in via AudioWorklet, 24 kHz PCM out. Declare all write tools as BLOCKING. Enable input and output audio transcription, session resumption and context window compression. On serverContent.interrupted, stop and clear playback immediately.

How to work:
1. First, write a short plan in PLAN.md: folder structure, API routes, components, and the order you will build them, mapped to acceptance IDs M1-M10. Then start.
2. Build Tier 1 only (M1-M6), in DATA_BACKEND=memory mode. Stop and tell me when M2 and M3 work so I can test on my phone.
3. Keep every file small and typed. Validate every tool argument with zod and return clear error objects the agent can speak.
4. Use the design tokens and fonts in section 4 exactly. It must look like the deck's wireframes, not a generic dashboard.
5. Write a seed script (npm run seed) and POST /api/demo/reset.
6. Log one structured JSON line per tool call and per session end.
7. If an SDK field name in the PRD is wrong for the installed @google/genai version, check the package types and the Live API docs and fix it. Do not drop the feature.
8. Never put GEMINI_API_KEY in client code. Never commit .env files.
9. Commit after each acceptance check passes, with a message naming the ID.
```

**Follow-up prompts:**

1. "Tier 1 passes. Now build Tier 2 in this order: M7 approvals, M8 offline queue, M9 unit economics, M10 field test log. Add the Firestore DataStore and keep memory mode working. Stop after each one for me to test."
2. "Write the Dockerfile and a deploy.sh that runs the commands in PRD section 9 with my project id as an argument. Then write README.md with the reviewer path from section 12 at the top, setup, env vars, architecture, and the test results table."
3. "Polish pass against section 4: spacing, the voice ring, the four-updates strip, empty and error states, Telugu and Hindi rendering. Then run through every check in section 12 and list anything failing."

## 15. Submission checklist

The dashboard asks for six items (Hack2skill reminder, 4 Dec): two short answers, three links and one PDF. Check every link in a logged-out browser before submitting.

- **1. Prototype brief.** Draft to edit: "FieldNote is a hands-free voice co-pilot for AC, appliance and electrical technicians. A technician speaks once, in Telugu, Hindi, English or a mix, and a Gemini Live agent reads back the parts and total, then on a spoken yes updates the job ticket, deducts toolbox stock, creates the invoice and sends the customer a WhatsApp summary. Discounts and warranty claims go to a supervisor as an approve-or-reject card, and the decision is spoken back. With no signal, notes queue on the phone and sync later. Every job shows what it cost to process. Built on the Gemini Live API (gemini-3.8-live), Gemini 3.5 Flash, Cloud Run and Firestore. This prototype is a mobile web app so reviewers can try it from a link; the production technician app is Android."
- **2. Working prototype link.** The Cloud Run URL (or Plan B URL), with the reviewer path and supervisor PIN in the brief or README.
- **3. Public GitHub repository.** README first screen: what it is, the reviewer path, a screenshot, the test results table. No `.env` files or keys in history.
- **4. Demo video link.** 1–2 minutes (section 16), uploaded as unlisted on YouTube or a Drive file set to "Anyone with the link".
- **5. Build journey.** Write it after testing, from what actually happened. Template: "We started with a voice gateway on Cloud Run, then moved to direct browser-to-Gemini Live with ephemeral tokens, which cut latency and a day of work. In noisy-room tests, the fan noise triggered false barge-ins, so we lowered start-of-speech sensitivity; [X of 12] runs then captured parts and totals correctly. The judges' offline ask shaped the record-now, process-later queue." Replace every claim with your real result.
- **6. Prototype deck (PDF).** Update the idea deck: replace the wireframe slide with real screenshots, add a slide each for offline queuing, the test results table and the unit economics table, and change the architecture slide to the built version (no separate voice gateway). Export as PDF.

Optional, same deadline: the social post giveaway (tag Google Cloud, YourStory and Hack2skill, use #BuildWithGemini, submit the post link through their form by 6 December).

## 16. Demo video script (1 min 50 s)

Record the phone screen with the phone's own recorder (it captures app audio) and the laptop screen for the supervisor; cut together, with English captions for every Telugu and Hindi line.

| Time | On screen | Audio |
|---|---|---|
| 0:00–0:10 | Title card: "FieldNote · speak once, four systems update". Then a technician's hands on an AC unit (stock or your own footage). | Voice-over: "Field technicians fix things with both hands. The paperwork waits, and parts go unbilled." |
| 0:10–0:35 | Phone: Today → Job #2041 → tap mic. Transcript fills in Telugu script. | Ravi (line 1): "Gas leak undi, capacitor replace chesanu… Bill pampu." Agent: "1 capacitor, total ₹850. Bill pampanaa?" |
| 0:35–0:50 | Agent speaking; Ravi cuts in; audio stops instantly; caption "Barge-in". | Ravi (line 2): "Aagu, aagu, repeat customer, padi percent discount ivvu." Agent: "10% needs approval, sending to your supervisor." |
| 0:50–1:05 | Laptop: `/supervisor` card "₹850 → ₹765", tap Approve. Phone: four-updates strip ticks Ticket, Stock, Invoice, Customer. | Agent: "Approved. ₹765, bill sent." |
| 1:05–1:15 | Close-out screen; then the WhatsApp message with the invoice link. | Voice-over: "One sentence: ticket closed, toolbox stock down one, invoice sent." |
| 1:15–1:35 | Offline mode on (amber). Job #2042, record line 4, "1 waiting". Toggle off: syncs, draft card, one tap. | Voice-over: "No signal in a basement? The note waits on the phone and closes the job when signal returns." |
| 1:35–1:45 | Economics tab and the field test table. | Voice-over: "Every job shows its cost: about ₹2.65 at paid rates. Tested in fan and traffic noise in Telugu and Hindi." |
| 1:45–1:50 | End card: team Cookie, built on Gemini Live, Gemini 3.5 Flash, Cloud Run, Firestore; the prototype link. | — |

Tips: use earphones while recording so the agent does not hear itself; record each segment separately and keep the best take; show the real numbers from your own test log, not the PRD's examples.

## Sources

- Hack2skill mails to you: shortlist with judges' feedback (4 Dec), "Submit your prototype by Sunday, 6 December" (4 Dec), "Your Build with Google Gemini prototype is due tomorrow" (5 Dec).
- Google Cloud mail "More information is needed to verify your account" (5 Dec).
- FieldNote idea deck (Google Slides), slides 2–11.
- [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing)
- [Gemini 3.8 Live model page](https://ai.google.dev/gemini-api/docs/models/gemini-3.8-live)
- [Gemini 3.1 Flash Live preview model page](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-live-preview)
- [Live API ephemeral tokens](https://ai.google.dev/gemini-api/docs/live-api/ephemeral-tokens)
- [Live API limits and specs, including languages and audio formats (Firebase AI Logic)](https://firebase.google.com/docs/ai-logic/live-api/limits-and-specs)
