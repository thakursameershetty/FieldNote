# FieldNote

**Speak once, four systems update.** A hands-free voice co-pilot for AC, appliance and electrical technicians. A technician says one sentence in Telugu, Hindi, English or a mix; a Gemini Live agent reads back the parts and total, and on a spoken "yes" updates the job ticket, deducts toolbox stock, creates the invoice and prepares the customer's WhatsApp summary. Discounts, warranty claims and big bills go to a supervisor, whose decision is spoken back. With no signal, notes queue on the phone and sync later. Every job shows what it cost to process.

## Try it (reviewer path)

1. Open the app link on a phone (Chrome on Android works best) and allow the microphone.
2. Tap **Job #2041** → tap the mic → say: *"Gas leak undi, capacitor replace chesanu, toolbox nunchi oka capacitor teesukunna. Bill pampu."* (or any sentence about fixing the AC).
3. The agent reads back **"1 capacitor · Total ₹850"**. Say *"Haa, pampu"* (or tap **Yes, send**).
4. To see an approval: while it reads back, cut in with *"Aagu, aagu, repeat customer, padi percent discount ivvu."* Then open **/supervisor** on a laptop (PIN **2041**), tap **Approve**, and hear the agent say the new total, ₹765.
5. Offline: on Today, open **⋯ → Offline mode**, open **Job #2042**, tap **Record note** and say *"Fridge cooling ledu, relay maarchanu, oka relay vaadanu, labour four hundred."* Turn Offline mode off: the note syncs into **"1 relay · Total ₹620"**; one tap closes the job.
6. Open **/supervisor/economics** for the per-job cost, and **/supervisor/tests** for the noise and barge-in test log.

**Reset demo** (top right of /supervisor) restores the seed data between takes. Field test runs are kept.

## Measured so far (local tests with real Gemini, 5 Dec 2026)

| Check | Result |
|---|---|
| Telugu-English close-out (#2041) | Read-back "1 capacitor · Total ₹850"; on "yes" stock 4 → 3, invoice created, WhatsApp link ready |
| Barge-in with discount | Playback stopped 226–249 ms after the speaker started talking; agent re-proposed ₹765 and sent it for approval |
| Supervisor approval spoken back | Approve on /supervisor → agent said "Discount approved, Total ₹765, bill send chesanu" in the same session |
| Offline note (#2042) | Saved with no signal, survived reload, synced in 6 s to "1 relay · Total ₹620", one tap committed, stock 2 → 1 |
| Exactly once | Saying yes twice, or replaying a queued commit, writes once (one stock ledger row) |
| Cost of a live job | ₹1.80 measured (33 s audio in, 18 s out, 15.4k text/tool tokens) at paid rates; PRD worked example ₹2.65 |

The noisy-room field tests (12 runs, fan/AC and traffic noise) are run on a real phone and logged at /supervisor/tests.

## How it works

```
Phone (Next.js PWA)                         Server (Next.js on Cloud Run)              Google
─────────────────────                       ─────────────────────────────              ──────
tap mic ──POST /api/live-token────────────▶ mint 1-use ephemeral token,  ────────────▶ Gemini API
                                            locked to model, tools, job context
mic → AudioWorklet 16 kHz PCM ─────────────────── WebSocket (token) ──────────────────▶ Gemini Live
agent audio 24 kHz ◀──────────────────────────────────────────────────────────────────  (gemini-3.8-live)
toolCall ──POST /api/jobs/:id/tools/:name─▶ propose / commit / approval / send ──────▶ Firestore
                                            (zod-validated, one transaction,
                                             idempotent on the draft id)
offline: WAV note in IndexedDB ──later──▶   /api/process-note → gemini-3.5-flash ─────▶ Gemini API
                                            → same draft shape → one-tap commit
```

- **Voice:** the browser talks straight to the Gemini Live API with a short-lived token, so the API key never reaches the phone and there is no separate voice gateway. Automatic voice activity detection uses low start-of-speech sensitivity so fans and compressors don't trigger it; on `interrupted` every queued audio buffer is stopped at once.
- **Writes happen in two steps:** `propose_close_out` prices the bill and checks guardrails (discount > 5%, warranty, bill > ₹5,000, stock-out) and only writes a draft; `commit_close_out` runs one transaction for the job, toolbox stock, ledger and invoice, and stores its result under `ops/commit-<draft>` so a repeat returns the first result.
- **Offline:** the phone counts as offline when `navigator.onLine` is false, two `/api/health` pings fail, or Offline mode is on. Notes are recorded as 16 kHz WAV (Gemini accepts WAV inline, not WebM) and kept in IndexedDB (Dexie) with an outbox; the sync worker retries with 2 s → 60 s backoff and marks items *Needs review* after 5 failures.
- **Economics:** the phone meters audio seconds in and out and reads text/tool tokens from the Live `usageMetadata`; the server prices each job with the formula in `src/lib/economics.ts`. Rates and the exchange rate are editable on the Economics tab.

## Run locally

```bash
npm install
cp .env.example .env.local      # then paste your GEMINI_API_KEY (AI Studio, free tier is fine)
npm run dev                     # http://localhost:3000, in-memory data seeded on boot
```

The mic needs HTTPS on a phone. To test on your own phone: `cloudflared tunnel --url http://localhost:3000` and open the https URL it prints.

| Variable | Default | Meaning |
|---|---|---|
| `GEMINI_API_KEY` | (required) | Gemini API key, server-side only |
| `DATA_BACKEND` | `memory` | `memory` (seeded on boot, single instance) or `firestore` |
| `GOOGLE_CLOUD_PROJECT` | | Firestore project |
| `LIVE_MODEL` | `gemini-3.8-live` | Live voice model |
| `NOTE_MODEL` | `gemini-3.5-flash` | Offline note model |
| `PUBLIC_BASE_URL` | request host | Origin used in WhatsApp invoice links |
| `SUPERVISOR_PIN` | `2041` | Gates /supervisor |

## Deploy to Cloud Run

```bash
GEMINI_API_KEY=... ./deploy.sh <your-project-id> [supervisor-pin]
```

This enables the APIs, creates Firestore in `asia-south1`, stores the key in Secret Manager, seeds Firestore (`npm run seed`), deploys with `gcloud run deploy --source .` (Dockerfile, standalone output, min 0 / max 3 instances, 512 MiB) and sets `PUBLIC_BASE_URL` to the service URL.

## Project map

- `src/lib/closeout.ts`: part matching (English/Telugu/Hindi aliases), pricing, guardrails, propose/commit/approval/send
- `src/lib/live/session.ts`, `src/lib/live/audio.ts`, `public/worklets/mic-processor.js`: browser Live session, mic, playback, barge-in, metering
- `src/lib/live-config.ts`: system instruction, tool declarations, VAD settings
- `src/lib/offline/*`: connectivity, IndexedDB queue, sync worker
- `src/lib/store/*`: `DataStore` interface with in-memory and Firestore versions
- `seed/demo.json`: the demo technician, toolbox, jobs, parts and prices
- `docs/PRD.md`: the product requirements

The production technician app is planned as Android; this prototype is a mobile web app so reviewers can try it from a link. All names and numbers in the demo data are made up.
