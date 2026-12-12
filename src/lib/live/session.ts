"use client";

import { GoogleGenAI, type LiveServerMessage, type Session } from "@google/genai";
import { VARIANTS } from "@/lib/languages";
import { base64ToBytes, bytesToBase64, MicCapture, PcmPlayer, type MicInfo } from "./audio";
import { SpeechGate, type MicMode, type RoomReason } from "./gate";

export type LiveStatus =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "waiting_approval"
  | "closed"
  | "error";

export interface Line {
  id: number;
  role: "technician" | "agent" | "system";
  text: string;
  final: boolean;
  at: string;
  /**
   * Spoken by the technician but not answered yet. Shown only as a "listening" bubble:
   * if FieldNote never answers (TV, other people, random talk), the line is dropped, never shown or saved.
   */
  pending?: boolean;
}

export interface Proposal {
  draftId: string;
  readback: string;
  totalInr: number;
  needsApproval: boolean;
  approvalReason?: string | null;
}

export interface LiveState {
  status: LiveStatus;
  /** The technician asked FieldNote to switch language (set_language): the chat follows. */
  langSwitch?: { lang: string; at: number };
  error?: string;
  lines: Line[];
  micLevel: number;
  agentLevel: number;
  proposal?: Proposal;
  updates: { ticket: boolean; stock: boolean; invoice: boolean; customer: boolean };
  stockAfter?: Record<string, number>;
  invoiceId?: string;
  invoiceUrl?: string;
  whatsappUrl?: string;
  approval?: {
    id: string;
    status: "pending" | "approved" | "rejected" | "withdrawn";
    since: number;
    /** Decided by FieldNote: demo auto-approve, or no answer in time (normal price). */
    auto?: "demo" | "timeout";
    /** No answer in time and the bill can't fall back: on hold. */
    held?: boolean;
  };
  lastBargeIn?: { stopMs: number; speechToStopMs: number | null; at: number };
  /** Hold: the mic sends nothing and the session stays open (the hard cap still applies). */
  muted: boolean;
  /** How the mic decides what to send: see lib/live/gate.ts. */
  micMode: MicMode;
  /** Hold-to-talk button is down. */
  held: boolean;
  /** The room has been loud for a few seconds. */
  loud: boolean;
  /** So loud that Hold to talk is the better choice. */
  suggestHold: boolean;
  /** The speaker echoes back about as loud as the technician: suggest lower volume or Hold to talk. */
  echoStrong: boolean;
  /** The gate in use now (Auto picks it) and why. */
  room: { level: "normal" | "noisy" | "hold"; reason: RoomReason };
  /** Is the mic letting sound through right now. */
  gateOpen: boolean;
  micInfo?: MicInfo;
  audioInSec: number;
  audioOutSec: number;
  tokensIn: number;
  tokensOut: number;
  tokensEstimated: boolean;
  /** Phone camera shared with FieldNote (repair help). */
  camera: "off" | "starting" | "on";
  facing: "environment" | "user";
  framesSent: number;
  /** Things FieldNote logged on the job during this call. */
  findingsLogged: number;
  /** With the camera on, FieldNote watches the work and speaks up on its own (next step, mistakes, safety). */
  guide: boolean;
}

export interface JobContext {
  jobId: string;
  idleCloseSec: number;
  hardCapSec: number;
  approvalWaitCapSec: number;
  /** Prebuilt voice; the same one is used for every reconnect of this call. */
  voice?: string;
  /** Languages the technician works in (codes from lib/languages). */
  langs?: string[];
  /** Who is holding the phone (a helper on a crew job talks as themselves). */
  techId?: string;
  /** The chat language they picked (VARIANTS id); null = whatever they speak. */
  chatLang?: string | null;
  /** Opened for repair help: the agent greets for that, not for the bill. */
  help?: boolean;
}

/** Camera frames: one a second, longest side 768 px, JPEG. Enough to see a part, cheap to send. */
const FRAME_MS = 1000;
const FRAME_PX = 768;
/** Helping on camera takes longer than talking through a bill. */
const HELP_CAP_SEC = 30 * 60;
/**
 * Watch and guide: while the technician works quietly on camera, ask FieldNote to look
 * again, soon after the view changes and settles (a cover off, a part out), else on a
 * slowing beat while nothing changes. It speaks only when it has something useful.
 */
const WATCH_BEATS_MS = [7000, 11000, 16000, 24000];
const WATCH_AFTER_CHANGE_MS = 1500;
const WATCH_MIN_GAP_MS = 5000;
/** Mean brightness change (0–255) between two tiny frames that counts as "the view changed". */
const CHANGE_AT = 14;

const initial = (): LiveState => ({
  status: "idle",
  lines: [],
  micLevel: 0,
  agentLevel: 0,
  muted: false,
  micMode: "auto",
  held: false,
  loud: false,
  suggestHold: false,
  echoStrong: false,
  room: { level: "normal", reason: "quiet" },
  gateOpen: false,
  updates: { ticket: false, stock: false, invoice: false, customer: false },
  audioInSec: 0,
  audioOutSec: 0,
  tokensIn: 0,
  tokensOut: 0,
  tokensEstimated: false,
  camera: "off",
  facing: "environment",
  framesSent: 0,
  findingsLogged: 0,
  guide: true,
});

const SPEECH_RMS = 0.04;
/** Technician speech with no answer this long after he stopped is treated as not meant for FieldNote. */
const IGNORE_AFTER_MS = 6000;

/**
 * Owns one Live API session for one job: mic in, agent audio out, transcripts,
 * tool calls forwarded to our API, barge-in, idle close and usage metering.
 */
export class LiveController {
  private state: LiveState = initial();
  private listeners = new Set<() => void>();
  private session?: Session;
  private mic?: MicCapture;
  private gate = new SpeechGate();
  private replyConfirmed = false;
  /** Phrases FieldNote heard but chose not to answer (dropped from the chat). */
  ignoredCount = 0;
  /** 40 ms of 16 kHz silence, sent in place of room noise. */
  private static SILENCE = bytesToBase64(new Int16Array(640).buffer);
  private player?: PcmPlayer;
  private ctx?: JobContext;
  private lineSeq = 0;
  private startedAt = 0;
  private lastActivity = 0;
  private tick?: ReturnType<typeof setInterval>;
  private approvalPoll?: ReturnType<typeof setInterval>;
  private resumeHandle?: string;
  private closing = false;
  private sentIds = new Set<number>();
  /** When the technician last said anything (ms), to rejoin a sentence split by a pause. */
  private lastTechAt = 0;
  private deliveredApproval = new Set<string>();
  private heldApproval = new Set<string>();
  private bargeIns: number[] = [];
  private speechOnsetWhilePlaying: number | null = null;
  private estimatedChars = 0;
  private closeAfterTurn = false;
  private reconnecting = false;
  private pendingText: string[] = [];
  /** Typed before the session was ready: sent right after START. */
  private typedQueue: string[] = [];
  private camStream?: MediaStream;
  private camVideo?: HTMLVideoElement;
  private camCanvas?: HTMLCanvasElement;
  private camTimer?: ReturnType<typeof setInterval>;
  /** Latest frame (base64 JPEG), kept with anything FieldNote logs. */
  private lastFrame?: string;
  private sigCanvas?: HTMLCanvasElement;
  private lastSig?: Uint8ClampedArray;
  /** When the view last changed a lot, and whether a look has been asked for since. */
  private changedAt = 0;
  private changeSeen = true;
  private lastWatchAt = 0;
  private watchBeat = 0;
  private watchPending = false;
  private agentSpokeAt = 0;

  // ---- store for useSyncExternalStore ----
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getSnapshot = () => this.state;
  private set(patch: Partial<LiveState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  get active() {
    return !["idle", "closed", "error"].includes(this.state.status);
  }

  // ---- lifecycle ----
  /** `muted` starts on hold, for a technician who wants to type instead of talk. */
  async start(ctx: JobContext, opts: { muted?: boolean; camera?: boolean } = {}) {
    if (this.active) return;
    this.ctx = ctx;
    this.closing = false;
    this.closeAfterTurn = false;
    const keep = this.state;
    this.state = {
      ...initial(),
      lines: keep.lines,
      updates: keep.updates,
      proposal: keep.proposal,
      approval: keep.approval,
      invoiceId: keep.invoiceId,
      whatsappUrl: keep.whatsappUrl,
      invoiceUrl: keep.invoiceUrl,
      micMode: keep.micMode,
    };
    this.set({ status: "connecting", muted: !!opts.muted });
    try {
      // Create audio output inside the tap so mobile browsers allow playback.
      this.player = new PcmPlayer();
      await this.player.resume();
      this.player.onIdle = () => {
        if (this.state.status === "speaking") this.set({ status: "listening" });
        this.maybeCloseAfterTurn();
      };
      await this.connect();
      this.mic = new MicCapture();
      try {
        await this.mic.start((pcm, rms) => this.onMicChunk(pcm, rms));
        this.set({ micInfo: this.mic.info });
      } catch (e) {
        // Typing works without a microphone; talking does not.
        if (!opts.muted) throw e;
        this.mic = undefined;
      }
      this.startedAt = Date.now();
      this.lastActivity = Date.now();
      this.tick = setInterval(() => this.onTick(), 250);
      if (opts.camera) void this.startCamera("environment", false);
    } catch (e) {
      this.fail(e);
    }
  }

  private async connect() {
    const ctx = this.ctx!;
    const res = await fetch("/api/live-token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: ctx.jobId, voice: ctx.voice, langs: ctx.langs, resume: !!this.resumeHandle, chatLang: ctx.chatLang ?? null }),
    });
    const tok = await res.json();
    if (!res.ok || !tok.ok) throw new Error(tok.error ?? "Could not get a voice token");
    const ai = new GoogleGenAI({ apiKey: tok.token, httpOptions: { apiVersion: "v1alpha" } });
    const config = { ...tok.config };
    if (this.resumeHandle) config.sessionResumption = { handle: this.resumeHandle };
    const resumed = !!this.resumeHandle;
    const session = await ai.live.connect({
      model: tok.model,
      config,
      callbacks: {
        onopen: () => undefined,
        onmessage: (m: LiveServerMessage) => this.onMessage(m, resumed),
        onerror: (e: ErrorEvent) => this.onSocketError(e.message || "Voice connection error"),
        onclose: (e: CloseEvent) => {
          if (this.closing) return;
          if (e.code !== 1000) this.onSocketError(e.reason || `Voice connection closed (${e.code})`);
          else void this.stop("server closed");
        },
      },
    });
    this.session = session;
    // setupComplete can arrive before connect() resolves: send anything queued now.
    const queued = this.pendingText.splice(0);
    queued.forEach((t) => this.sendText(t));
  }

  private async onSocketError(msg: string) {
    if (this.closing) return;
    // Try one resume if we have a handle; otherwise give up and let the UI fall back.
    if (this.resumeHandle && !this.reconnecting) {
      this.reconnecting = true;
      try {
        await this.connect();
        this.reconnecting = false;
        return;
      } catch {
        this.reconnecting = false;
      }
    }
    this.fail(new Error(msg));
  }

  private fail(e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    this.addLine("system", msg, true);
    this.set({ status: "error", error: msg });
    void this.stop("error");
  }

  async stop(reason = "user") {
    if (this.closing) return;
    // Nothing to stop (e.g. React dev double-mount): stay idle.
    if (!this.session && !this.mic && !this.player && this.state.status === "idle") return;
    this.closing = true;
    clearInterval(this.tick);
    clearInterval(this.approvalPoll);
    this.stopCamera(false);
    this.mic?.stop();
    this.mic = undefined;
    try {
      this.session?.close();
    } catch {
      /* ignore */
    }
    this.session = undefined;
    if (this.player) {
      this.set({ audioOutSec: this.player.samplesReceived / 24000 });
      this.player.close();
      this.player = undefined;
    }
    this.finalizeLines(undefined, undefined, false);
    const s = this.state;
    if (s.status !== "error") this.set({ status: "closed", micLevel: 0, agentLevel: 0 });
    await this.flushTranscript();
    if (this.ctx && s.audioInSec > 0) {
      const tokensEstimated = s.tokensIn === 0;
      const est = Math.round(this.estimatedChars / 4);
      await fetch(`/api/jobs/${this.ctx.jobId}/metrics`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          audioInSec: round1(s.audioInSec),
          audioOutSec: round1(this.state.audioOutSec),
          tokensIn: tokensEstimated ? est + 2500 : s.tokensIn,
          tokensOut: tokensEstimated ? Math.round(est / 3) + 100 : s.tokensOut,
          tokensEstimated,
          bargeIns: this.bargeIns,
        }),
      }).catch(() => undefined);
    }
    this.bargeIns = [];
    void reason;
  }

  // ---- audio in ----
  /** Hold or resume the microphone without closing the session. */
  setMuted(muted: boolean) {
    this.lastActivity = Date.now();
    this.set({ muted, micLevel: 0 });
    // Started typing-only without a microphone: ask for it now.
    if (!muted && !this.mic && this.session) {
      const mic = new MicCapture();
      this.mic = mic;
      mic.start((pcm, rms) => this.onMicChunk(pcm, rms)).catch(() => {
        this.mic = undefined;
        this.set({ muted: true });
        this.addLine("system", "Microphone unavailable · you can keep typing", true);
      });
    }
  }

  /** Change how the mic picks up speech, mid-call is fine. */
  setMicMode(mode: MicMode) {
    this.gate.mode = mode;
    this.gate.setHeld(false, Date.now());
    this.set({ micMode: mode, held: false });
  }

  /** Hold-to-talk button pressed or released. */
  setHeld(held: boolean) {
    this.lastActivity = Date.now();
    this.gate.setHeld(held, Date.now());
    this.set({ held });
  }

  private onMicChunk(pcm: ArrayBuffer, rms: number) {
    if (!this.session || this.reconnecting) return;
    const now = Date.now();
    if (this.state.muted) {
      this.lastActivity = now; // on hold is not idle
      return;
    }
    // Only speech close to the phone goes through; the room is sent as silence.
    // What the speaker is playing right now, so FieldNote's own voice coming back is not sent.
    const speaker = this.player?.playing ? (this.player.level() ?? 0) : 0;
    const pass = this.gate.push(pcm, rms, now, speaker);
    if (pass) {
      if (rms > SPEECH_RMS || this.gate.mode === "hold") this.lastActivity = now;
      if (rms > SPEECH_RMS && this.player?.playing && this.speechOnsetWhilePlaying === null) this.speechOnsetWhilePlaying = performance.now();
    }
    if (!this.player?.playing) this.speechOnsetWhilePlaying = null;
    try {
      if (pass) for (const c of pass) this.session.sendRealtimeInput({ audio: { data: bytesToBase64(c), mimeType: "audio/pcm;rate=16000" } });
      else this.session.sendRealtimeInput({ audio: { data: LiveController.SILENCE, mimeType: "audio/pcm;rate=16000" } });
    } catch {
      return;
    }
    const patch: Partial<LiveState> = { audioInSec: this.state.audioInSec + 0.04, micLevel: pass ? Math.min(1, rms * 6) : 0 };
    if (!!pass !== this.state.gateOpen) patch.gateOpen = !!pass;
    if (this.gate.loud !== this.state.loud) patch.loud = this.gate.loud;
    if (this.gate.suggestHold !== this.state.suggestHold) patch.suggestHold = this.gate.suggestHold;
    if (this.gate.echoStrong !== this.state.echoStrong) patch.echoStrong = this.gate.echoStrong;
    if (this.gate.effective !== this.state.room.level || this.gate.reason !== this.state.room.reason) {
      patch.room = { level: this.gate.effective, reason: this.gate.reason };
    }
    this.set(patch);
  }

  // ---- server messages ----
  private onMessage(m: LiveServerMessage, resumed: boolean) {
    if (m.setupComplete) {
      this.set({ status: "listening" });
      if (!resumed) {
        this.sendText(this.ctx?.help ? "START HELP" : "START");
        this.typedQueue.splice(0).forEach((t) => this.sendText(t));
      }
    }
    if (m.sessionResumptionUpdate?.resumable && m.sessionResumptionUpdate.newHandle) {
      this.resumeHandle = m.sessionResumptionUpdate.newHandle;
    }
    if (m.goAway && this.resumeHandle) void this.onSocketError("goAway");

    const sc = m.serverContent;
    if (sc?.interrupted) this.onInterrupted();
    if (sc?.inputTranscription?.text) {
      this.lastActivity = Date.now();
      this.appendPartial("technician", sc.inputTranscription.text);
      this.estimatedChars += sc.inputTranscription.text.length;
    }
    // The model answered: whatever was said just before was the technician talking to it.
    // (Only a fresh answer counts: talk that starts while it is still mid-sentence waits for the next one.)
    if (sc?.outputTranscription?.text || sc?.modelTurn?.parts?.some((p) => p.inlineData?.data)) this.acknowledge();
    if (m.toolCall?.functionCalls?.length) this.acknowledge(true);
    if (sc?.outputTranscription?.text) {
      this.appendPartial("agent", sc.outputTranscription.text);
      this.estimatedChars += sc.outputTranscription.text.length;
    }
    for (const p of sc?.modelTurn?.parts ?? []) {
      if (p.inlineData?.data && p.inlineData.mimeType?.startsWith("audio/")) {
        this.player?.play(base64ToBytes(p.inlineData.data));
        this.lastActivity = Date.now();
        this.agentSpokeAt = Date.now();
        if (this.watchPending) {
          // It had something to say: keep looking often.
          this.watchPending = false;
          this.watchBeat = 0;
        }
        if (this.state.status !== "speaking" && this.state.status !== "waiting_approval") this.set({ status: "speaking" });
      }
    }
    if (sc?.turnComplete) {
      // Looked and stayed quiet: look a little less often until something changes.
      if (this.watchPending) {
        this.watchPending = false;
        this.watchBeat = Math.min(WATCH_BEATS_MS.length - 1, this.watchBeat + 1);
      }
      this.replyConfirmed = false;
      this.finalizeLines();
      this.maybeCloseAfterTurn();
    }
    if (m.usageMetadata) this.addUsage(m.usageMetadata);
    if (m.toolCall?.functionCalls?.length) void this.onToolCalls(m.toolCall.functionCalls);
  }

  private onInterrupted() {
    // Whatever cut in gets judged by the next answer, not this one.
    this.replyConfirmed = false;
    const stopMs = this.player?.flush() ?? 0;
    const speechToStopMs =
      this.speechOnsetWhilePlaying !== null ? Math.round(performance.now() - this.speechOnsetWhilePlaying) : null;
    this.speechOnsetWhilePlaying = null;
    this.bargeIns.push(speechToStopMs ?? Math.round(stopMs * 10) / 10);
    // The agent was cut off. A few words that were barely heard just go; a longer line
    // ends with "…" so it reads as interrupted rather than broken.
    const lines = [...this.state.lines];
    const i = lines.findLastIndex((l) => l.role === "agent" && !l.final);
    if (i >= 0) {
      const t = lines[i].text.trim();
      if (t.split(/\s+/).filter(Boolean).length < 5) lines.splice(i, 1);
      else lines[i] = { ...lines[i], text: /[.!?…]$/.test(t) ? t : `${t}…` };
      this.set({ lines });
    }
    this.finalizeLines("agent");
    this.set({
      status: this.state.approval?.status === "pending" ? "waiting_approval" : "listening",
      lastBargeIn: { stopMs: Math.round(stopMs * 10) / 10, speechToStopMs, at: Date.now() },
    });
    console.info(JSON.stringify({ event: "barge_in", stopMs, speechToStopMs }));
  }

  private addUsage(u: NonNullable<LiveServerMessage["usageMetadata"]>) {
    const text = (d?: { modality?: string; tokenCount?: number }[]) =>
      (d ?? []).filter((x) => x.modality === "TEXT").reduce((s, x) => s + (x.tokenCount ?? 0), 0);
    // Audio is billed per minute (metered separately), so only count text/tool tokens here.
    const tin = u.promptTokensDetails ? text(u.promptTokensDetails) + (u.toolUsePromptTokenCount ?? 0) : 0;
    const tout = u.responseTokensDetails ? text(u.responseTokensDetails) : 0;
    if (tin || tout) this.set({ tokensIn: this.state.tokensIn + tin, tokensOut: this.state.tokensOut + tout });
  }

  // ---- tools ----
  private async onToolCalls(calls: { id?: string; name?: string; args?: Record<string, unknown> }[]) {
    this.set({ status: "thinking" });
    this.lastActivity = Date.now();
    const responses = [];
    for (const fc of calls) {
      const result = await this.callTool(fc.name ?? "", fc.args ?? {}, true);
      responses.push({ id: fc.id, name: fc.name, response: result });
    }
    try {
      this.session?.sendToolResponse({ functionResponses: responses });
    } catch {
      /* session gone */
    }
    if (this.state.status === "thinking")
      this.set({ status: this.state.approval?.status === "pending" ? "waiting_approval" : "listening" });
  }

  /**
   * The technician changed the chat language in the app. Reconnects ask for it from the start;
   * a call that is on now is told once, and switches without saying anything.
   */
  setChatLang(lang: string | null) {
    if (!this.ctx || this.ctx.chatLang === lang) return;
    this.ctx.chatLang = lang;
    if (this.session && this.state.status !== "connecting") {
      this.sendText(`LANGUAGE: ${lang ? (VARIANTS[lang]?.label ?? lang) : "whatever language the technician speaks"}`);
    }
  }

  /** Runs a tool against our API and updates the UI. Public so taps can do the same as voice. */
  async callTool(name: string, args: Record<string, unknown>, fromModel = false) {
    // Switching language happens on the phone: the chat follows, and the next reconnect keeps it.
    if (name === "set_language") {
      const lang = String(args.language ?? "");
      if (!VARIANTS[lang]) return { ok: false, error: `Unknown language ${lang}`, say_next: "Ask which language they want, in one short line." };
      if (this.ctx) this.ctx.chatLang = lang;
      this.set({ langSwitch: { lang, at: Date.now() } });
      return { ok: true, language: VARIANTS[lang].label, say_next: `Say one short line in ${VARIANTS[lang].label} and keep to it from now on.` };
    }
    const jobId = this.ctx!.jobId;
    let result: Record<string, unknown>;
    // A finding carries what the camera saw at that moment, and who is holding the phone.
    const body =
      name === "log_finding" || name === "ask_supervisor"
        ? { ...args, snapshot: this.state.camera === "on" ? this.lastFrame : undefined, technician_id: this.ctx?.techId }
        : args;
    try {
      const res = await fetch(`/api/jobs/${jobId}/tools/${name}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      result = await res.json();
    } catch {
      result = { ok: false, error: "No connection to the FieldNote server", say_next: "Say the network dropped and to try again." };
    }
    if (fromModel) this.estimatedChars += JSON.stringify(args).length + JSON.stringify(result).length;
    this.applyToolResult(name, result);
    if (name === "ask_supervisor" && result.ok) {
      this.addLine("system", `Asked the supervisor · ${String(args.question ?? "").trim()}`, true);
    }
    if (name === "log_finding" && result.ok) {
      this.addLine("system", `Added to job · ${String(args.text ?? "").trim()}`, true);
      this.set({ findingsLogged: this.state.findingsLogged + 1 });
    }
    return result;
  }

  private applyToolResult(name: string, r: Record<string, unknown>) {
    if (!r.ok) return;
    if (name === "propose_close_out" && r.draft_id) {
      this.set({
        proposal: {
          draftId: String(r.draft_id),
          readback: String(r.readback),
          totalInr: Number(r.total_inr),
          needsApproval: !!r.needs_approval,
          approvalReason: (r.approval_reason as string) ?? null,
        },
      });
      // The technician changed the work: the old supervisor request is gone.
      if (r.withdrew_supervisor_request && this.state.approval) {
        clearInterval(this.approvalPoll);
        this.set({ approval: undefined, status: "thinking" });
        this.addLine("system", "Supervisor request withdrawn", true);
      }
    }
    if (name === "request_approval" && r.approval_id) {
      this.set({ approval: { id: String(r.approval_id), status: "pending", since: Date.now() }, status: "waiting_approval" });
      this.pollApproval(String(r.approval_id));
    }
    if (name === "commit_close_out" && r.invoice_id) {
      this.set({
        invoiceId: String(r.invoice_id),
        invoiceUrl: String(r.invoice_url),
        stockAfter: r.stock_after as Record<string, number>,
        proposal: this.state.proposal ? { ...this.state.proposal, totalInr: Number(r.total_inr) } : undefined,
      });
      // Tick the strip one by one as the writes have landed.
      this.set({ updates: { ...this.state.updates, ticket: true } });
      setTimeout(() => this.set({ updates: { ...this.state.updates, stock: true } }), 180);
      setTimeout(() => this.set({ updates: { ...this.state.updates, invoice: true } }), 360);
    }
    if (name === "send_invoice" && r.whatsapp_url) {
      this.set({ whatsappUrl: String(r.whatsapp_url), updates: { ...this.state.updates, customer: true } });
      this.closeAfterTurn = true;
    }
  }

  private pollApproval(id: string) {
    clearInterval(this.approvalPoll);
    this.approvalPoll = setInterval(async () => {
      try {
        const r = await fetch(`/api/approvals/${id}`).then((x) => x.json());
        if (r.ok && r.approval.status === "pending" && r.holdMessage && !this.heldApproval.has(id)) {
          // Nobody answered and the bill can't fall back to the normal price: say so once.
          this.heldApproval.add(id);
          this.addLine("system", "No answer from the supervisor · bill on hold", true);
          if (this.state.approval) this.set({ approval: { ...this.state.approval, held: true } });
          this.lastActivity = Date.now();
          if (this.session) this.sendText(r.holdMessage);
        }
        if (!r.ok || r.approval.status === "pending") return;
        clearInterval(this.approvalPoll);
        if (r.approval.status === "withdrawn") return;
        if (this.deliveredApproval.has(id)) return;
        this.deliveredApproval.add(id);
        const status = r.approval.status as "approved" | "rejected";
        const auto = r.approval.auto as "demo" | "timeout" | undefined;
        this.set({
          approval: { id, status, since: this.state.approval?.since ?? Date.now(), auto },
          status: this.session ? "thinking" : this.state.status,
          proposal: this.state.proposal && r.totalInr != null ? { ...this.state.proposal, totalInr: r.totalInr, needsApproval: false } : this.state.proposal,
        });
        this.addLine(
          "system",
          auto === "demo"
            ? "Auto-approved (demo mode)"
            : auto === "timeout"
              ? "No answer from the supervisor · normal price"
              : status === "approved"
                ? "Supervisor approved"
                : "Supervisor rejected",
          true,
        );
        this.lastActivity = Date.now();
        if (this.session) this.sendText(r.message);
      } catch {
        /* keep polling */
      }
    }, 2000);
  }

  // ---- taps that mirror voice ----
  sayYes() {
    if (this.session) {
      this.sendText("Yes, send the bill.");
      this.addLine("technician", "Yes, send the bill. (tap)", true);
      return true;
    }
    return false;
  }

  /** A typed message from the technician: shown as their bubble, answered like speech. */
  sendTyped(text: string) {
    const t = text.trim();
    if (!t) return;
    this.lastActivity = Date.now();
    this.finalizeLines(undefined, undefined, false);
    this.addLine("technician", t, true);
    if (this.session && this.state.status !== "connecting") this.sendText(t);
    else this.typedQueue.push(t);
  }

  sendText(text: string) {
    if (!this.session) {
      this.pendingText.push(text);
      return;
    }
    try {
      this.session?.sendClientContent({ turns: [{ role: "user", parts: [{ text }] }], turnComplete: true });
      this.estimatedChars += text.length;
    } catch {
      /* ignore */
    }
  }

  // ---- timers ----
  /** The model is answering: what the technician just said was for it. Show it and save it. */
  private acknowledge(force = false) {
    if (this.replyConfirmed && !force) return;
    if (!this.replyConfirmed) this.gate.confirmSpeaker(Date.now());
    this.replyConfirmed = true;
    if (!this.state.lines.some((l) => l.pending)) return;
    this.set({ lines: this.state.lines.map((l) => (l.pending ? { ...l, pending: false } : l)) });
    void this.flushTranscript();
  }

  /** Speech the model chose not to answer is not part of the conversation: drop it. */
  private dropIgnored(now: number) {
    if (now - this.lastTechAt < IGNORE_AFTER_MS || this.player?.playing || this.state.status === "thinking") return;
    const kept = this.state.lines.filter((l) => !l.pending);
    if (kept.length === this.state.lines.length) return;
    this.ignoredCount += this.state.lines.length - kept.length;
    this.set({ lines: kept });
  }

  private onTick() {
    if (!this.ctx) return;
    const now = Date.now();
    this.dropIgnored(now);
    this.set({ agentLevel: this.player?.playing ? Math.min(1, (this.player.level() ?? 0) * 5) : 0 });
    const waiting = this.state.approval?.status === "pending";
    const helping = this.ctx.help || this.state.camera !== "off";
    const cap = Math.max(waiting ? this.ctx.approvalWaitCapSec : this.ctx.hardCapSec, helping ? HELP_CAP_SEC : 0) * 1000;
    if (now - this.startedAt > cap) {
      this.addLine("system", "Session time limit reached", true);
      void this.stop("hard cap");
      return;
    }
    if (!waiting && !this.player?.playing && now - this.lastActivity > this.ctx.idleCloseSec * 1000) {
      void this.stop("idle");
      return;
    }
    this.maybeWatch(now);
  }

  /** Turn watch-and-guide on or off (the camera keeps showing either way). */
  setGuide(on: boolean) {
    this.watchBeat = 0;
    this.lastWatchAt = Date.now();
    this.set({ guide: on });
    if (this.session && this.state.camera === "on") this.sendText(on ? "GUIDE ON" : "GUIDE OFF");
  }

  private maybeWatch(now: number) {
    const st = this.state;
    if (!st.guide || st.camera !== "on" || !this.session || this.reconnecting || st.muted) return;
    if (st.status !== "listening" || this.player?.playing || st.gateOpen || this.watchPending) return;
    // Never talk over the technician or straight after FieldNote itself.
    if (now - this.lastTechAt < 3500 || now - this.agentSpokeAt < 4000 || now - this.lastWatchAt < WATCH_MIN_GAP_MS) return;
    const settled = !this.changeSeen && now - this.changedAt >= WATCH_AFTER_CHANGE_MS;
    const due = now - Math.max(this.lastWatchAt, this.agentSpokeAt, this.lastTechAt) >= WATCH_BEATS_MS[this.watchBeat];
    if (!settled && !due) return;
    this.changeSeen = true;
    if (settled) this.watchBeat = 0;
    this.lastWatchAt = now;
    this.watchPending = true;
    this.sendText(settled ? "WATCH: the view just changed" : "WATCH");
  }

  private maybeCloseAfterTurn() {
    if (this.closeAfterTurn && !this.player?.playing) {
      setTimeout(() => {
        if (!this.player?.playing) void this.stop("job done");
      }, 1500);
    }
  }

  // ---- transcript ----
  private appendPartial(role: "technician" | "agent", text: string) {
    const lines = [...this.state.lines];
    // A new speaker closes the other speaker's open line.
    this.finalizeLines(role === "technician" ? "agent" : "technician", lines);
    const last = lines[lines.length - 1];
    const now = Date.now();
    // Technician paused mid-sentence and carried on: keep it one bubble, not two fragments.
    const resume =
      role === "technician" && last?.role === "technician" && last.final && !this.sentIds.has(last.id) && now - this.lastTechAt < 6000;
    if (role === "technician") this.lastTechAt = now;
    if (last && last.role === role && (!last.final || resume)) {
      const joined = !last.final ? last.text + text : `${last.text}${/^\s/.test(text) ? "" : " "}${text}`;
      lines[lines.length - 1] = { ...last, text: joined, final: false };
    } else {
      lines.push({
        id: ++this.lineSeq,
        role,
        text: text.trimStart(),
        final: false,
        at: new Date().toISOString(),
        ...(role === "technician" ? { pending: true } : {}),
      });
    }
    this.set({ lines });
  }

  private finalizeLines(role?: "technician" | "agent", into?: Line[], flush = true) {
    const lines = into ?? [...this.state.lines];
    let changed = false;
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].final && (!role || lines[i].role === role)) {
        lines[i] = { ...lines[i], final: true, text: lines[i].text.trim() };
        changed = true;
      }
    }
    if (!into && changed) this.set({ lines });
    if (!into && changed && flush) void this.flushTranscript();
  }

  private addLine(role: Line["role"], text: string, final: boolean) {
    this.set({ lines: [...this.state.lines, { id: ++this.lineSeq, role, text, final, at: new Date().toISOString() }] });
  }

  private async flushTranscript() {
    if (!this.ctx) return;
    const fresh = this.state.lines.filter((l) => l.final && !l.pending && l.text && !this.sentIds.has(l.id));
    if (!fresh.length) return;
    fresh.forEach((l) => this.sentIds.add(l.id));
    await fetch(`/api/jobs/${this.ctx.jobId}/transcript`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lines: fresh.map(({ role, text, at }) => ({ role, text, at })) }),
    }).catch(() => undefined);
  }

  // ---- camera (repair help) ----
  /** The live camera, for the preview on screen. */
  get cameraStream() {
    return this.camStream;
  }

  /** Share the camera with FieldNote. `announce` tells the agent mid-call; a help call starts with it on. */
  async startCamera(facing: LiveState["facing"] = this.state.facing, announce = true) {
    if (this.camStream || this.state.camera === "starting") return;
    this.set({ camera: "starting" });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play().catch(() => undefined);
      // The call ended while the camera was opening.
      if (!this.active) {
        stream.getTracks().forEach((t) => t.stop());
        this.set({ camera: "off" });
        return;
      }
      this.camStream = stream;
      this.camVideo = video;
      this.lastActivity = Date.now();
      this.set({ camera: "on", facing });
      this.lastSig = undefined;
      this.changeSeen = true;
      this.watchBeat = 0;
      this.lastWatchAt = Date.now();
      clearInterval(this.camTimer);
      this.camTimer = setInterval(() => this.sendFrame(), FRAME_MS);
      if (announce && this.session && this.state.status !== "connecting") this.sendText("CAMERA ON");
    } catch {
      this.set({ camera: "off" });
      this.addLine("system", "Camera unavailable · allow camera access to show FieldNote the job", true);
    }
  }

  stopCamera(announce = true) {
    clearInterval(this.camTimer);
    this.camTimer = undefined;
    const had = !!this.camStream;
    this.camStream?.getTracks().forEach((t) => t.stop());
    this.camStream = undefined;
    this.camVideo = undefined;
    if (this.state.camera !== "off") this.set({ camera: "off" });
    if (had && announce && this.session) this.sendText("CAMERA OFF");
  }

  /** Back camera ↔ selfie camera, without telling the agent it went off. */
  async flipCamera() {
    const next = this.state.facing === "environment" ? "user" : "environment";
    this.stopCamera(false);
    await this.startCamera(next, false);
  }

  private sendFrame() {
    const v = this.camVideo;
    if (!v || !v.videoWidth || !this.session || this.reconnecting) return;
    // Paused means paused: nothing leaves the phone, picture included.
    if (this.state.muted) return;
    const scale = Math.min(1, FRAME_PX / Math.max(v.videoWidth, v.videoHeight));
    const c = (this.camCanvas ??= document.createElement("canvas"));
    c.width = Math.round(v.videoWidth * scale);
    c.height = Math.round(v.videoHeight * scale);
    c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
    const data = c.toDataURL("image/jpeg", 0.6).split(",")[1];
    if (!data) return;
    this.noteChange(c);
    this.lastFrame = data;
    try {
      this.session.sendRealtimeInput({ video: { data, mimeType: "image/jpeg" } });
    } catch {
      return;
    }
    // Working on camera in silence isn't idle.
    this.lastActivity = Date.now();
    this.set({ framesSent: this.state.framesSent + 1 });
  }

  /** Compare a 24×18 grey copy of this frame with the last one: did the view change? */
  private noteChange(src: HTMLCanvasElement) {
    const t = (this.sigCanvas ??= document.createElement("canvas"));
    t.width = 24;
    t.height = 18;
    const g = t.getContext("2d", { willReadFrequently: true });
    if (!g) return;
    g.drawImage(src, 0, 0, 24, 18);
    const px = g.getImageData(0, 0, 24, 18).data;
    const sig = new Uint8ClampedArray(24 * 18);
    for (let i = 0; i < sig.length; i++) sig[i] = (px[i * 4] * 3 + px[i * 4 + 1] * 6 + px[i * 4 + 2]) / 10;
    if (this.lastSig) {
      let d = 0;
      for (let i = 0; i < sig.length; i++) d += Math.abs(sig[i] - this.lastSig[i]);
      if (d / sig.length > CHANGE_AT) {
        this.changedAt = Date.now();
        this.changeSeen = false;
      }
    }
    this.lastSig = sig;
  }

  reset() {
    void this.stop("reset");
    this.state = initial();
    this.sentIds.clear();
    this.lineSeq = 0;
    this.resumeHandle = undefined;
    this.listeners.forEach((l) => l());
  }
}

const round1 = (n: number) => Math.round(n * 10) / 10;
