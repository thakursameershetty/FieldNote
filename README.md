# FieldNote

**Speak once, four systems update.** FieldNote is a hands-free voice co-pilot for AC, appliance and electrical technicians in India.

A technician says one sentence in Telugu, Hindi, English or a mix. A Gemini Live agent reads back the parts and the total. On a spoken "yes" it:
- updates the job ticket;
- takes the parts out of the toolbox stock;
- creates the invoice;
- prepares the customer's WhatsApp summary.

Discounts, warranty claims and big bills go to a supervisor, and their decision is spoken back to the technician. With no signal, notes queue on the phone and sync later. Every job shows what it cost to process.

**Live demo:** https://fieldnote.up.railway.app
**Supervisor console:** https://fieldnote.up.railway.app/supervisor (PIN **2041**)

Use Chrome on Android for the best results, and allow the microphone and camera. On a laptop, open the supervisor console next to a phone running the technician app.

## What it does

**For the technician (phone)**
- **Voice close-out.** Describe the repair in your own words. The agent matches the parts (with English, Telugu and Hindi names), prices the bill, reads it back, and closes the job on "yes". You can cut in at any point to change something.
- **Camera help.** Turn on the camera during a call. The agent watches as you work: it reads model plates, spots the part you are holding, and speaks up when something looks wrong. One switch changes it from guiding as you work to answering only when asked.
- **Asks the supervisor for you.** When the agent needs a decision it cannot make, it sends the question with a camera picture into the supervisor's chat. It never claims to have sent something it did not.
- **Photos and videos to the supervisor.** Send up to 6 photos or short videos (15 MB each) with a note, then carry on working. AI describes what the pictures show for the supervisor, in their language. The files are stored in Cloudflare R2.
- **Your language, kept.** The chat opens in the language from the technician's profile (Hindi for Imran, Telugu for Ravi), opening line included. Pick another from the chat's language button (Telugu, Tenglish, Hindi, Hinglish, Tamil and more, or the original words) and the agent speaks it and keeps to it. The choice is remembered per technician, so a shared phone keeps each person's. Say *"Telugu lo matladu"* during a call and the chat and the agent switch.
- **Hears you, not itself.** In small rooms and corners the phone's speaker bounces back into the mic. While FieldNote talks, it learns how much of its own voice comes back and holds that back, so it doesn't interrupt itself, and you can still cut in. If the echo is as loud as your voice, it asks you to turn the volume down or use Hold to talk.
- **Walkie-talkie.** Hold to talk to the supervisor. Messages are transcribed, translated into the listener's language, and can be played in a voice in that language.
- **Works offline.** Voice notes are saved on the phone with no signal. When the signal returns they turn into a priced draft that closes with one tap.
- **Step-by-step guide.** **Menu → How to use FieldNote** opens `/help`: 11 swipeable slides, one feature each, with real screens. Any slide can be linked, e.g. `/help#offline`.
- **Mobile-first.** Installs to the home screen as an app (PWA), runs full screen, and gives haptic feedback on key actions.

**For the supervisor (laptop or phone)**
- **Approvals and chats** in one place: discount, warranty and big-bill requests, and the technicians' questions, photos and voice notes. Approve or reject by tap, voice or typed reply. The decision is spoken back to the technician during the live call.
- **When the supervisor doesn't answer** (out of coverage, busy): after 5 minutes a discount or warranty claim falls back to the normal price, so the technician can still bill and leave. Bills over the limit, stock-outs and checks stay on hold, and FieldNote tells the technician to call the supervisor. Every request card shows what will happen.
- **Demo auto-approve.** For trying FieldNote without a supervisor at hand, requests approve themselves after 5 seconds, marked "Auto-approved (demo mode)" on both screens. On by default; turn it off in the sidebar (or the phone menu) to approve by hand. Reset demo turns it back on.
- **Call summaries** of each approval call, in English or the supervisor's own language (one-tap toggle).
- **Add stock from a bill.** Photograph a supplier bill, and AI reads the items, quantities and prices into stock for review before saving.
- **Team contacts.** Add people, and edit anyone's name, phone, languages, location and toolbox. The supervisor edits their own details there too, and technicians can change their own name, phone and language from **⋯ → My details** on their phone.
- **Gemini usage.** The sidebar shows OK, High (amber at 80% of a limit) or At limit. Open it for each model's requests left today and when the daily quota resets (1:30 PM IST). Technicians see what's left under **Menu → Gemini today**.
- **Jobs, team, stock and analytics,** plus a per-job cost page (`/supervisor/economics`) and the noise and barge-in field-test log (`/supervisor/tests`).

## Try it (reviewer path)

1. Open the live demo on a phone and allow the microphone. You are signed in as **Ravi**. Use the menu on the Today screen to switch technician.
2. Tap **Job #2041** (Voltas split AC). Start the call and say: *"Gas leak undi, capacitor replace chesanu, toolbox nunchi oka capacitor teesukunna. Bill pampu."* Any sentence about fixing the AC works.
3. The agent reads back **"1 capacitor · Total ₹850"**. Say *"Haa, pampu"* or tap **Yes, send**. The job closes, stock goes down by one and the invoice link is ready.
4. **Approval:** on another job, while the agent reads back the bill, cut in with *"Aagu, aagu, repeat customer, padi percent discount ivvu."* Demo auto-approve approves it after 5 seconds and the agent says the new total. To approve it yourself, open the supervisor console on a laptop (PIN **2041**), turn **Demo auto-approve** off, then tap **Approve**.
5. **Camera help:** on **Job #2038** (Daikin AC, display blinking), turn on the camera, point it at the unit, and ask what to check.
6. **Photos:** on any job, tap the photos button, take two or three pictures, add a note and send. They appear in the supervisor's chat with an AI description.
7. **Offline:** on Today, open **⋯ → Offline mode**. Open **Job #2042**, tap **Record voice note** and say *"Fridge cooling ledu, relay maarchanu, oka relay vaadanu, labour four hundred."* Turn Offline mode off. The note syncs into **"1 relay · Total ₹620"**, and one tap closes the job.
8. **Bill intake:** in the supervisor console, go to **Stock → Add from a bill** and photograph any parts bill.
9. **Language:** switch technician to **Imran** and open **Job #2051**. The chat opens in Hindi, from his profile. Change it with the language button at the top and it stays changed. Start a call and say *"Telugu lo matladu"*: the chat and the agent move to Telugu.

**Reset demo** in the supervisor console restores the sample data between takes. Field-test runs are kept.

The demo runs on a free Gemini API key with small daily limits. **Gemini usage** in the supervisor console shows what's left. At a limit, FieldNote says so and when to try again instead of hanging; voice notes still save. The daily quota resets at 1:30 PM IST.

## Measured (local tests with real Gemini, 5 Dec 2026)

| Check | Result |
|---|---|
| Telugu-English close-out (#2041) | Read back "1 capacitor · Total ₹850". On "yes": stock 4 → 3, invoice created, WhatsApp link ready |
| Barge-in with a discount | Playback stopped 226–249 ms after the speaker started talking. The agent re-proposed ₹765 and sent it for approval |
| Supervisor approval spoken back | After Approve, the agent said "Discount approved, Total ₹765, bill send chesanu" in the same call |
| Offline note (#2042) | Saved with no signal, survived a reload, synced in 6 s to "1 relay · Total ₹620". One tap committed it, stock 2 → 1 |
| Exactly once | Saying yes twice, or replaying a queued commit, writes once (one stock ledger row) |
| Cost of a live job | ₹1.80 measured at paid rates (33 s audio in, 18 s out, 15.4k text and tool tokens). The PRD worked example is ₹2.65 |

## How it works

<p align="center"><img src="docs/flow.png" alt="FieldNote flow chart. What comes in: the technician's voice (Hindi, Telugu, English), camera and photos, the supervisor's Telugu voice notes, and walkie messages. Gemini 3.8 Live talks and listens in real time, sees the camera and calls tools; Gemini 3.5 Flash translates, summarises, reads photos and fills the job form. The FieldNote server checks prices and stock and writes every record. What gets done: job updated, stock counted, invoice PDF with history, the customer's WhatsApp, and the supervisor's approval." width="100%"></p>

Everything the team says, shows or sends goes into one conversation. Gemini 3.8 Live handles the live call; Gemini 3.5 Flash handles translation, summaries and photos. The FieldNote server checks prices and stock and writes every record, so the job, stock, bill, customer message and approval are all done without anyone typing.

### Under the hood

<p align="center"><img src="docs/architecture.svg" alt="FieldNote architecture: the technician's phone gets a one-use token from the FieldNote server, then streams mic audio and camera frames straight to Gemini Live and plays the agent's voice. Tool calls from Gemini Live go through the phone to the server's validated tool APIs, which write to the data store. Notes, photos and bills go to the server, which uses Gemini 3.5 Flash and Gemini TTS and stores files in Cloudflare R2. The supervisor's laptop uses the approvals and messages APIs." width="100%"></p>

- **Voice.** The browser talks straight to the Gemini Live API with a short-lived token. The API key never reaches the phone, and no separate voice server is needed. Voice detection uses low start-of-speech sensitivity so fans and compressors don't trigger it. When the technician interrupts, all queued audio stops at once.
- **Camera help.** The phone sends camera frames into the live call. It checks for big changes in the picture and prompts the agent to look again after the view changes, so guidance arrives without being asked. Proactive audio lets the agent stay silent when there is nothing useful to say.
- **Two-step writes.** `propose_close_out` prices the bill, checks the guardrails and writes only a draft. The guardrails are: discount over 5%, warranty, bill over ₹5,000, and out of stock. `commit_close_out` then updates the job, toolbox stock, stock ledger and invoice together, keyed to the draft, so a repeat returns the first result instead of writing twice.
- **Talking to the supervisor.** `request_approval` handles billing decisions and `ask_supervisor` handles everything else. Both post into the supervisor's chat with the job context and a camera picture. The agent is only allowed to say it has asked once one of these calls succeeds.
- **Languages.** Messages, photo descriptions and call summaries are translated into the listener's language with Gemini. Spoken versions use Gemini text-to-speech in a voice distinct from the agent's.
- **Usage limits.** Every Gemini request goes through `src/lib/usage.ts`, which counts it per model, per minute and per day (days end at midnight Pacific, when Gemini's daily quota resets). Limits come from `GEMINI_LIMITS`. A model at its limit is skipped for the fallback model; when every model is at its limit the API answers 429 with a plain "try again in N minutes" and a `retry-after`, and no request is sent. A quota error from Gemini pauses that model until it should have recovered. Reconnecting a live call already in progress is counted but never refused. Google doesn't report remaining quota to apps, so "left" is FieldNote's own count against the limits; counts are in memory and start again on deploy.
- **Chat language.** The chat's language starts as the technician's profile language and is kept on the phone per technician. It is sent with the live-token request, and the system instruction tells the agent to speak only that language from its first line. A `set_language` tool lets the agent switch when the technician asks, and the chat follows; changing it in the app sends the running call a `LANGUAGE:` cue, and the agent switches without comment. Opening lines in Hindi, Hinglish, Telugu and Tenglish are built in (`src/lib/greetings.ts`), so they appear at once with no Gemini call; other languages are translated as before.
- **File storage.** Photos, videos, camera frames and voice recordings go to a Cloudflare R2 bucket over its S3-compatible API (signed with `aws4fetch`), so they survive restarts and redeploys. Job records, chats and stock live in the data store. If R2 is not configured or cannot be reached, files are kept in the data store instead, and reads check both, so nothing is lost.
- **Offline.** The phone counts as offline when the browser reports no connection, two health checks fail, or Offline mode is on. Notes are recorded as 16 kHz WAV and kept in IndexedDB (Dexie) with an outbox. The sync worker retries with a 2 s → 60 s backoff and marks items *Needs review* after 5 failures.
- **Cost per job.** The phone meters audio seconds in and out and reads text and tool tokens from the Live usage data. The server prices each job with the formula in `src/lib/economics.ts`. Rates and the exchange rate can be edited.

## Built with

Next.js 16 (App Router) · React · TypeScript · Tailwind CSS v4 · Gemini Live API (`gemini-3.8-live`) · Gemini 3.5 Flash / Flash-Lite · Gemini TTS · zod · Dexie (IndexedDB) · Cloudflare R2 (files) · Firestore (optional) · deployed on Railway (Docker), with a Cloud Run script included.

## Run locally

```bash
npm install
cp .env.example .env.local      # then add your GEMINI_API_KEY from Google AI Studio
npm run dev                     # http://localhost:3000, in-memory data seeded on start
```

A phone needs HTTPS for the microphone and camera. To test on your own phone, run `cloudflared tunnel --url http://localhost:3000` and open the https address it prints.

| Variable | Default | Meaning |
|---|---|---|
| `GEMINI_API_KEY` | (required) | Gemini API key, server-side only |
| `DATA_BACKEND` | `memory` | `memory` (seeded on start, single instance) or `firestore` |
| `GOOGLE_CLOUD_PROJECT` | | Firestore project |
| `LIVE_MODEL` | `gemini-3.8-live` | Live voice model |
| `NOTE_MODEL` | `gemini-3.5-flash` | Notes, photos, bills and translation |
| `PUBLIC_BASE_URL` | request host | Address used in WhatsApp invoice links |
| `SUPERVISOR_PIN` | `2041` | PIN for the supervisor console |
| `GEMINI_LIMITS` | `gemini-3.5-flash=20/d,5/m` | Request limits per model, e.g. `gemini-3.5-flash=20/d,5/m; gemini-3.5-flash-lite=1000/d,15/m; gemini-3.8-live=50/d,3/m`. Models not listed are counted but not limited |
| `MEDIA_BASE` | | Optional CDN address for the demo page's videos and slide deck, tried first; the app's own copies come last |
| `MEDIA_TAG` | `media-v14` | Git tag for the backup copies on GitHub (jsDelivr, then GitHub's raw file server), tried after the CDN. The main demo video skips them and falls back to the app's copy. Tag each new media version |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | | Optional. Keeps photos, videos, camera frames and voice recordings in Cloudflare R2 so they survive restarts. Without them, files stay in the data store |

## Deploy

**Cloudflare R2 (files):**
1. In the Cloudflare dashboard, open **R2 Object Storage** and create a bucket, for example `fieldnote-media`.
2. Open **Manage API tokens**, then **Create API token**, with **Object Read & Write** on that bucket only.
3. Set `R2_ACCOUNT_ID` (shown on the R2 overview, also part of the S3 endpoint `https://<account-id>.r2.cloudflarestorage.com`), `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET`.

Keep the API token itself: the S3 access keys are tied to it. Deleting the token stops the keys working. The bucket stays private: files are served through the app's own routes (`/api/messages/:id/media/:n`, `/api/snapshots/:id`), never from a public bucket URL.

**Railway (the live demo):** install the Railway CLI, then run `railway init`, set the variables above (`DATA_BACKEND=memory`, plus the four `R2_` variables), and run `railway up`. Railway builds the included `Dockerfile` (Next.js standalone output).

**Cloud Run with Firestore:**

```bash
GEMINI_API_KEY=... ./deploy.sh <your-project-id> [supervisor-pin]
```

The script:
- enables the APIs and creates Firestore in `asia-south1`;
- stores the key in Secret Manager;
- seeds Firestore;
- deploys from source with the Dockerfile;
- sets `PUBLIC_BASE_URL`.

## Project map

- `src/app/job/[id]/JobScreen.tsx`: the technician's job screen (live call, camera, chat, photos, offline notes).
- `src/app/supervisor/*`: the supervisor console (approvals and chats, jobs, team, stock, bill intake, analytics, tests).
- `src/lib/live/session.ts`, `src/lib/live/audio.ts`, `public/worklets/`: browser Live session, mic, playback, barge-in, camera watching, metering.
- `src/lib/live-config.ts`: the agent's instructions, tool declarations and voice detection settings.
- `src/lib/closeout.ts`: part matching, pricing, guardrails, and propose/commit/approval/send.
- `src/lib/approval-timers.ts`: demo auto-approve and the no-answer fallback.
- `src/lib/live/gate.ts`: which mic sound reaches the model (room noise, other voices, FieldNote's own echo).
- `src/lib/ask-supervisor.ts`, `src/lib/voice-messages.ts`, `src/lib/media-messages.ts`: questions, walkie messages and photos for the supervisor.
- `src/lib/bill-reader.ts`, `src/lib/approval-summary.ts`: supplier bill reading and call summaries.
- `src/lib/offline/*`: connection checks, the IndexedDB queue and the sync worker.
- `src/lib/store/*`: the data store, with in-memory and Firestore versions.
- `src/lib/blobs.ts`: file storage (Cloudflare R2, falling back to the data store).
- `seed/demo.json`: demo technicians, toolboxes, jobs, parts and prices.
- `docs/PRD.md`: product requirements.

The production technician app is planned for Android. This prototype is a mobile web app so reviewers can try it from a link. All names and numbers in the demo data are made up.
