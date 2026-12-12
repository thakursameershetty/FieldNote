export type Lang = "te" | "hi" | "en";
export type ApplianceType = "ac" | "refrigerator" | "washing_machine";

export type JobStatus =
  | "assigned"
  | "in_progress"
  | "awaiting_approval"
  | "ready_to_close"
  | "closed";

export type ApprovalType = "discount" | "warranty" | "over_limit" | "stock_out" | "review";

export interface Technician {
  id: string;
  name: string;
  phoneMasked: string;
  /** Full number as they or the supervisor typed it (the seeded team has none). */
  phone?: string;
  toolboxId: string;
  team: string;
  /** Language codes from lib/languages, main language first (what messages are translated into). */
  languages: string[];
  /** Set when the supervisor added them (the seeded team has none). */
  createdAt?: string;
}

export interface Toolbox {
  id: string;
  name: string;
  /** "store": a location's store room (godown), where stock lives until it goes into a toolbox. */
  kind?: "toolbox" | "store";
  area: string;
  stock: Record<string, number>;
  updatedAt?: string;
}

export interface CatalogueItem {
  sku: string;
  name: string;
  short: string;
  aliases: string[];
  unitPriceInr: number;
  /** What it last cost us from a supplier (from a bill). */
  costInr?: number;
  applianceTypes: ApplianceType[];
}

export interface Customer {
  id: string;
  name: string;
  phoneMasked: string;
  area: string;
  isRepeat: boolean;
}

export interface DraftPart {
  sku: string;
  name: string;
  short: string;
  qty: number;
  unitPriceInr: number;
  lineTotalInr: number;
}

export interface CloseOutDraft {
  draftId: string;
  fault: string;
  workDone: string;
  parts: DraftPart[];
  timeSpentMin?: number;
  labourInr: number;
  discountPct: number;
  discountReasonQuote?: string;
  /** Discount the technician asked for while it waits for approval. */
  requestedDiscountPct?: number;
  subtotalInr: number;
  totalInr: number;
  warrantyClaim: boolean;
  languageMix: Lang[];
  readback: string;
  needsApproval: boolean;
  approvalReasons: ApprovalType[];
  approvalId?: string;
  approvalStatus?: "pending" | "approved" | "rejected" | "withdrawn";
  stockShort?: { sku: string; short: string; asked: number; inToolbox: number }[];
  source: "live" | "offline_note";
  createdAt?: string;
}

export interface TranscriptLine {
  role: "technician" | "agent" | "system";
  text: string;
  at: string;
}

export interface JobMetrics {
  audioInSec: number;
  audioOutSec: number;
  tokensIn: number;
  tokensOut: number;
  tokensEstimated: boolean;
  noteAudioSec?: number;
  noteTokensIn?: number;
  noteTokensOut?: number;
  sessions: number;
  bargeIns?: number[];
  costInr?: number;
}

export interface Job {
  id: string;
  /** Last part name the agent could not match, and how many times in a row. Stops it asking again and again. */
  clarify?: { name: string; count: number };
  number: number;
  customerId: string;
  /** The lead: owns the bill and the close-out. */
  technicianId: string;
  /** Helpers working the job with the lead (ids, lead not included). */
  crew?: string[];
  appliance: { type: ApplianceType; label: string; brand?: string; model?: string };
  area: string;
  status: JobStatus;
  complaint?: string;
  fault?: string;
  workDone?: string;
  timeSpentMin?: number;
  partsUsed?: { sku: string; qty: number; unitPriceInr: number }[];
  draft?: CloseOutDraft;
  invoiceId?: string;
  transcript?: TranscriptLine[];
  /** Facts and instructions the AI pulled out of voice messages; the live agent gets them as context. */
  notes?: JobNote[];
  /** What FieldNote saw and logged while helping on camera: the job's task track. */
  findings?: JobFinding[];
  metrics?: JobMetrics;
  source?: "live" | "offline_note";
  /** "help": a camera-help session not tied to a job (no customer, no bill). Hidden from job lists. */
  kind?: "help";
  createdAt: string;
  startedAt?: string;
  committedAt?: string;
  closedAt?: string;
}

export interface LineItem {
  label: string;
  sku?: string;
  qty: number;
  unitPriceInr: number;
  totalInr: number;
}

export interface Invoice {
  id: string;
  jobId: string;
  jobNumber: number;
  publicToken: string;
  customerName: string;
  area: string;
  appliance: string;
  lineItems: LineItem[];
  labourInr: number;
  subtotalInr: number;
  discountPct: number;
  discountInr: number;
  discountApprovalId?: string;
  totalInr: number;
  status: "draft" | "sent";
  summaryEn: string;
  summaryLocal: string;
  localLang: Lang;
  sentVia?: "whatsapp" | "sms";
  sentAt?: string;
  createdAt: string;
  /** Bill history: 1 for the first bill; each add-on after closing makes the next version. */
  version?: number;
  previousInvoiceId?: string;
  supersededBy?: string;
  /** What this version added to the one before ("1 × AC outdoor stand"). */
  added?: string[];
}

export interface Approval {
  id: string;
  jobId: string;
  jobNumber?: number;
  draftId: string;
  type: ApprovalType;
  beforeInr: number;
  afterInr: number;
  reasonQuote: string;
  status: "pending" | "approved" | "rejected" | "withdrawn";
  technicianName?: string;
  appliance?: string;
  customerNote?: string;
  /** From the draft: what the technician found and did. */
  fault?: string;
  workDone?: string;
  /** AI brief of the call for the supervisor (filled in a few seconds after the request). */
  summary?: string;
  /** The technician's words, in English. */
  quoteEnglish?: string;
  /** The same brief in the supervisor's language (code in summaryLang). */
  summaryLocal?: string;
  summaryLang?: string;
  /** Raised after the bill was already sent (toolbox was short a part): a restock notice, not a yes/no. */
  afterCommit?: boolean;
  decidedBy?: string;
  decidedAt?: string;
  /** Decided by FieldNote, not a person: "demo" auto-approve, or "timeout" (no answer, normal price). */
  auto?: "demo" | "timeout";
  /** No answer in time on a request that can't fall back to the normal price: the bill stays on hold. */
  heldAt?: string;
  /** Set once the phone has told the live session about the decision. */
  deliveredAt?: string;
  createdAt: string;
}

export interface StockLedgerRow {
  id: string;
  toolboxId: string;
  sku: string;
  delta: number;
  /** The job a part was used on; empty for restocks and moves. */
  jobId: string;
  /** Why the stock changed. Missing on older rows: used on a job. */
  reason?: "job" | "restock" | "move";
  /** For a move: the toolbox on the other end. */
  otherToolboxId?: string;
  /** e.g. "Bill 4521 · Sri Sai Traders". */
  note?: string;
  idempotencyKey: string;
  at: string;
}

export interface EventRow {
  id: string;
  jobId?: string;
  action: string;
  payload?: unknown;
  transcriptExcerpt?: string;
  at: string;
}

export interface FieldTest {
  id: string;
  phrase: string;
  language: string;
  noise: string;
  bargeInStopped: boolean;
  bargeInStopMs?: number;
  fieldsCorrect: boolean;
  notes?: string;
  at: string;
}

export interface EconomicsSettings {
  liveAudioInUsdPerMin: number;
  liveAudioOutUsdPerMin: number;
  liveTextInUsdPerM: number;
  liveTextOutUsdPerM: number;
  noteInUsdPerM: number;
  noteOutUsdPerM: number;
  noteAudioTokensPerSec: number;
  fxInrPerUsd: number;
  infraInrPerJob: number;
  messagingInrPerJob: number;
  subscriptionInrPerMonth: number;
  jobsPerDay: number;
  workDaysPerMonth: number;
  typedMinutesPerJob: number;
  spokenMinutesPerJob: number;
  techHourlyInr: number;
}

export interface Settings {
  economics: EconomicsSettings;
  guardrails: { maxDiscountPctWithoutApproval: number; maxTotalInrWithoutApproval: number };
  session: { hardCapSec: number; idleCloseSec: number; approvalWaitCapSec: number };
  /**
   * When nobody answers a request. timeoutSec: discounts and warranty claims fall back to the
   * normal price, other requests stay on hold. demoAutoApproveSec: 0 is off; otherwise every
   * request is approved after that many seconds (for demos with no supervisor at hand).
   */
  approvals: { timeoutSec: number; demoAutoApproveSec: number };
  labourDefaults: Record<ApplianceType, number>;
  business: { name: string; city: string };
}

/** One fact or instruction taken from a walkie-talkie message. */
export type FindingKind = "fault" | "measurement" | "part_needed" | "step_done" | "safety" | "note";

/** One thing FieldNote logged while helping on camera, with the frame it saw. */
export interface JobFinding {
  id: string;
  kind: FindingKind;
  text: string;
  /** Part named, for part_needed: feeds the bill later. */
  partName?: string;
  /** Camera frame at that moment (GET /api/snapshots/<id>). */
  snapshotId?: string;
  /** Who was holding the phone. */
  technicianId?: string;
  at: string;
}

export interface JobNote {
  text: string;
  by: "supervisor" | "technician";
  byName: string;
  at: string;
  messageId: string;
}

/**
 * Walkie-talkie voice message between the supervisor and one technician, or
 * the whole team. The AI listens: transcript, a one-line English gist, and any
 * notes that matter for the job go onto the job automatically.
 */
export interface VoiceMessage {
  id: string;
  from: "supervisor" | "technician";
  fromName: string;
  /** The technician it is to (or from). "all" is a broadcast to the team. */
  technicianId: string;
  jobId?: string;
  jobNumber?: number;
  durationSec: number;
  transcript: string;
  english: string;
  notes: string[];
  /** A pending approval the supervisor approved or rejected in this message. */
  decision?: { approvalId: string; status: "approved" | "rejected" };
  /**
   * What the supervisor seemed to decide about a pending request, by voice. Never applied on its own:
   * the supervisor confirms it in a pop-up (money changes only on a tap).
   */
  suggestion?: { approvalId: string; intent: "approved" | "rejected"; totalInr: number };
  /** Language mostly spoken (code from lib/languages). */
  lang?: string;
  /** What was said, translated for each listener whose language differs: code → text. */
  translations?: Record<string, string>;
  /**
   * Photos and videos from the field. A media message has no voice (durationSec 0): its
   * transcript is the technician's typed note, its english what the AI sees in the pictures.
   */
  media?: MessageMedia[];
  /** Typed, not spoken: no recording (transcript is the text; listeners hear it read aloud). */
  typed?: boolean;
  /** A question FieldNote put to the supervisor for the technician: waiting for their reply. */
  ask?: boolean;
  createdAt: string;
}

export interface MessageMedia {
  /** Served at /api/messages/<message id>/media/<n>. */
  n: number;
  kind: "photo" | "video";
  mime: string;
  width?: number;
  height?: number;
  durationSec?: number;
  /** A still for a video, at /media/<n>?poster=1. */
  poster?: boolean;
}
