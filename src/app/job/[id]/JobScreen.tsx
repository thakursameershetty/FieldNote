"use client";

import { haptic } from "@/lib/haptics";
import { PlayGlyph } from "@/components/PlayGlyph";
import { hasWords } from "@/components/Transcript";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { BottomGlow, type GlowTone } from "@/components/BottomGlow";
import { FourUpdates } from "@/components/FourUpdates";
import { ArrowLeftIcon } from "@/components/icons/arrow-left";
import { AudioLinesIcon } from "@/components/icons/audio-lines";
import { ChevronRightIcon } from "@/components/icons/chevron-right";
import { HistoryIcon } from "@/components/icons/history";
import { HourglassIcon } from "@/components/icons/hourglass";
import { MenuIcon } from "@/components/icons/menu";
import { MicIcon } from "@/components/icons/mic";
import { ReceiptTextIcon } from "@/components/icons/receipt-text";
import { SendIcon } from "@/components/icons/send";
import { StampIcon } from "@/components/icons/stamp";
import Strands from "@/components/Strands";
import { WifiOffIcon } from "@/components/icons/wifi-off";
import { RefreshCWIcon } from "@/components/icons/refresh-cw";
import { XIcon } from "@/components/icons/x";
import { Icon } from "@/components/Icon";
import { applianceIcon } from "@/components/appliance";
import { Switch } from "@/components/controls";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import { VoicePicker, VoiceSwatch } from "@/components/VoicePicker";
import { RadioDot, Sheet, SheetButton, SheetLabel } from "@/components/Sheet";
import { useVoicePref } from "@/hooks/useVoicePref";
import { useLangPref } from "@/hooks/useLangPref";
import { useMicMode } from "@/hooks/useMicMode";
import type { MicMode, RoomReason } from "@/lib/live/gate";
import type { MicInfo } from "@/lib/live/audio";
import { langByCode, variantsFor } from "@/lib/languages";
import type { Voice } from "@/lib/voices";
import { OfflineBanner, QueueSheet, useQueue } from "@/components/Queue";
import type { TLine } from "@/components/Transcript";
import { MediaSheet, PhotosGlyph } from "@/components/Media";
import {
  onWalkiePlayback,
  HoldToTalk,
  MessageBubble,
  sendWalkie,
} from "@/components/Walkie";
import { usePoll } from "@/hooks/usePoll";
import { useTechId } from "@/hooks/useTechId";
import { seedTranslation, useTranslatePref, useTranslations } from "@/hooks/useTranslation";
import { greetingEn, greetingIn, type GreetingKind } from "@/lib/greetings";
import { TARGETS, type TranslateTarget } from "@/lib/translate";
import { MicCapture, pcmToWav } from "@/lib/live/audio";
import { LiveController } from "@/lib/live/session";
import { db } from "@/lib/offline/db";
import {
  reportLiveFailure,
  setOfflineMode,
  useConnectivity,
} from "@/lib/offline/connectivity";
import { enqueue, runSync } from "@/lib/offline/sync";
import { isBroadcast } from "@/lib/broadcast";
import type { JobView } from "@/lib/queries";
import type { VoiceMessage } from "@/lib/types";
import { cn } from "@/lib/utils";

const MAX_NOTE_SEC = 90;

/**
 * The live job screen, laid out like Gemini Live: a small title, the
 * conversation as chat bubbles, the bill pinned above the controls, and a
 * soft glow from the bottom edge that swells with whoever is talking.
 */
export function JobScreen({ id }: { id: string }) {
  const router = useRouter();
  const { data: view, reload } = usePoll<JobView>(`/api/jobs/${id}`, 2000, {
    cacheKey: `job-${id}`,
  });
  const conn = useConnectivity();
  const { notes } = useQueue();
  const live = useMemo(() => new LiveController(), []);
  const s = useSyncExternalStore(
    live.subscribe,
    live.getSnapshot,
    live.getSnapshot,
  );
  const [queueOpen, setQueueOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [voice, setVoice] = useVoicePref();
  const [langCodes] = useLangPref();
  const langKey = langCodes.join(",");
  const [phoneTech] = useTechId();
  const [voicesOpen, setVoicesOpen] = useState(false);
  const [listenOpen, setListenOpen] = useState(false);
  const [micMode, setMicMode] = useMicMode();
  // The live session follows the chosen mode, even mid-call.
  useEffect(() => live.setMicMode(micMode), [live, micMode]);
  const [elapsed, setElapsed] = useState(0);
  // Typing instead of talking: the mic is on hold while the type bar is open.
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // Conversation scroller; `stick` is true while it is scrolled to the bottom.
  const streamRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  // Offline recording
  const rec = useRef<{
    mic: MicCapture;
    chunks: ArrayBuffer[];
    started: number;
  } | null>(null);
  const [recording, setRecording] = useState(false);
  const recLevel = useRef(0);
  const [recSec, setRecSec] = useState(0);

  useEffect(() => {
    return () => {
      void live.stop("unmount");
    };
  }, [live]);

  useEffect(() => {
    if (s.status === "error") reportLiveFailure();
  }, [s.status]);

  const job = view?.job;
  // Camera help that isn't one of their jobs: no customer, no bill.
  const help = job?.kind === "help";
  const committed =
    job?.status === "ready_to_close" || job?.status === "closed";
  const offline = !conn.online;
  const liveActive = live.active;
  const holdMode = micMode === "hold" && liveActive && !offline && !s.muted;

  // Once the bill goes out on this visit and the agent has finished, go to the close-out screen.
  // A job that was already closed when opened stays here: the chat with the supervisor goes on.
  const closedOnOpen = useRef<boolean | null>(null);
  useEffect(() => {
    if (job && closedOnOpen.current === null) closedOnOpen.current = job.status === "closed";
  }, [job]);
  useEffect(() => {
    if (
      job?.status === "closed" &&
      closedOnOpen.current === false &&
      (s.status === "closed" || s.status === "idle")
    ) {
      const t = setTimeout(() => router.push(`/job/${id}/done`), 1200);
      return () => clearTimeout(t);
    }
  }, [job?.status, s.status, id, router]);

  // The chat language (set further down), read when a call starts.
  const chatLangRef = useRef<string | null>(null);
  const startLive = useCallback(
    (opts?: { muted?: boolean; camera?: boolean }) => {
      if (!view) return;
      void live.start(
        {
          jobId: id,
          techId:
            view.crew?.find((t) => t.id === phoneTech)?.id ??
            view.job.technicianId,
          help: !!opts?.camera,
          idleCloseSec: view.session.idleCloseSec,
          hardCapSec: view.session.hardCapSec,
          approvalWaitCapSec: view.session.approvalWaitCapSec,
          voice: voice.id,
          langs: langKey.split(","),
          chatLang: chatLangRef.current,
        },
        opts,
      );
    },
    [live, view, id, voice.id, langKey, phoneTech],
  );

  // Show FieldNote the job: share the camera (starting the call if it isn't on).
  const showCamera = () => {
    if (live.active) void live.startCamera();
    else startLive({ camera: true });
  };

  // Opened from "Get help" on Today (?help=1): start the call with the camera on, once.
  const helpStarted = useRef(false);
  useEffect(() => {
    if (helpStarted.current || !view || offline) return;
    if (!new URLSearchParams(location.search).has("help")) return;
    helpStarted.current = true;
    history.replaceState(null, "", location.pathname);
    if (view.job.status === "ready_to_close" || view.job.status === "closed")
      return;
    startLive({ camera: true });
  }, [view, offline, startLive]);

  const openTyping = () => {
    setTyping(true);
    if (live.active) live.setMuted(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  };
  const backToVoice = () => {
    setTyping(false);
    setDraft("");
    if (live.active) live.setMuted(false);
    else startLive();
  };
  const sendDraft = () => {
    const text = draft.trim();
    if (!text) return;
    // First message starts a session on hold: the agent answers out loud and in text.
    if (!live.active) startLive({ muted: true });
    live.sendTyped(text);
    setDraft("");
    stick.current = true;
    inputRef.current?.focus();
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (offline) setTyping(false);
  }, [offline]);

  const stopRecording = useCallback(async () => {
    const r = rec.current;
    if (!r) return;
    rec.current = null;
    r.mic.stop();
    setRecording(false);
    recLevel.current = 0;
    const durationSec = (Date.now() - r.started) / 1000;
    if (durationSec < 1) return;
    await db.voiceNotes.put({
      id: crypto.randomUUID(),
      jobId: id,
      blob: pcmToWav(r.chunks),
      mime: "audio/wav",
      durationSec,
      recordedAt: new Date().toISOString(),
      status: "queued",
      attempts: 0,
      nextAttemptAt: 0,
    });
    window.dispatchEvent(new Event("fieldnote:queue"));
    haptic("success");
    setToast("Saved offline · it will sync when signal returns");
    void runSync();
  }, [id]);

  const startRecording = useCallback(async () => {
    const mic = new MicCapture();
    const chunks: ArrayBuffer[] = [];
    rec.current = { mic, chunks, started: Date.now() };
    setRecording(true);
    setRecSec(0);
    try {
      await mic.start((pcm, rms) => {
        chunks.push(pcm.slice(0));
        recLevel.current = Math.min(1, rms * 6);
      });
    } catch (e) {
      rec.current = null;
      setRecording(false);
      haptic("error");
      setToast(e instanceof Error ? e.message : "Microphone unavailable");
    }
  }, []);

  const discardRecording = () => {
    const r = rec.current;
    rec.current = null;
    r?.mic.stop();
    setRecording(false);
    recLevel.current = 0;
    setToast("Note discarded");
  };

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => {
      const sec = rec.current ? (Date.now() - rec.current.started) / 1000 : 0;
      setRecSec(sec);
      if (sec >= MAX_NOTE_SEC) void stopRecording();
    }, 250);
    return () => clearInterval(t);
  }, [recording, stopRecording]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Session clock for the title.
  useEffect(() => {
    if (!liveActive) return;
    const started = Date.now();
    const t = setInterval(() => setElapsed((Date.now() - started) / 1000), 500);
    return () => {
      clearInterval(t);
      setElapsed(0);
    };
  }, [liveActive]);

  // Dark call screen: paint the page behind it dark too (overscroll, browser chrome).
  useEffect(() => {
    const html = document.documentElement;
    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]',
    );
    const before = meta?.content;
    html.style.background = "#0B0B10";
    meta?.setAttribute("content", "#0B0B10");
    return () => {
      html.style.background = "";
      if (meta && before) meta.setAttribute("content", before);
    };
  }, []);

  // Read every frame by the glow; never causes a re-render.
  const glowLevel = useCallback(() => {
    if (rec.current) return recLevel.current;
    const st = live.getSnapshot();
    return st.muted ? st.agentLevel : Math.max(st.micLevel, st.agentLevel);
  }, [live]);

  // ---- Walkie-talkie with the supervisor ----
  // Whoever holds this phone, if they're on the job's crew (a helper talks as themselves); else the lead.
  const crewList = view?.crew;
  const me = crewList?.find((t) => t.id === phoneTech) ?? crewList?.[0];
  const techId = me?.id ?? view?.job.technicianId;
  const crewMates = (crewList ?? []).filter((t) => t.id !== techId);
  // The supervisor's name once they've set one: "Priya approved", "Hold to talk to Priya".
  const supName = view?.supervisor?.name && view.supervisor.name !== "Supervisor" ? view.supervisor.name : null;
  const Sup = supName ?? "Supervisor";
  const sup = supName ?? "supervisor";
  const { data: walkie, reload: reloadWalkie } = usePoll<{
    messages: VoiceMessage[];
  }>(techId ? `/api/messages?technicianId=${techId}` : null, 2500);
  const walkieMsgs = useMemo(
    () => (walkie?.messages ?? []).filter((m) => !m.jobId || m.jobId === id),
    [walkie, id],
  );
  // The language this technician hears the supervisor in (their main one).
  const hearLang = me?.languages?.[0] ?? view?.technician?.languages?.[0];
  const seenMsgs = useRef<Set<string> | null>(null);
  const [autoPlayId, setAutoPlayId] = useState<string | null>(null);
  useEffect(() => {
    if (!walkie) return;
    // Messages already there when the screen opened are history, not news.
    if (!seenMsgs.current) {
      seenMsgs.current = new Set(walkieMsgs.map((m) => m.id));
      return;
    }
    for (const m of walkieMsgs) {
      if (seenMsgs.current.has(m.id)) continue;
      seenMsgs.current.add(m.id);
      // Photos from a crewmate show in the thread; nothing to play.
      if (m.media?.length) continue;
      // The supervisor, or someone else working this job with him.
      if (
        m.from !== "supervisor" &&
        (m.technicianId === techId || m.jobId !== id)
      )
        continue;
      stick.current = true;
      // In a live session the agent passes it on in his language; otherwise play the real voice.
      if (live.active) live.sendText(relayText(m, hearLang));
      // eslint-disable-next-line react-hooks/set-state-in-effect
      else setAutoPlayId(m.id);
    }
  }, [walkie, walkieMsgs, live, hearLang, techId, id]);

  // Recording a reply holds the live mic so the agent doesn't hear it too.
  const wasMuted = useRef(false);
  const holdLiveMic = useCallback(() => {
    wasMuted.current = live.getSnapshot().muted;
    if (live.active) live.setMuted(true);
  }, [live]);
  // A team-lead message playing out loud would be heard by the live mic as if the technician
  // said it. Pause listening while it plays.
  const playbackHeld = useRef(false);
  const wasMutedForPlayback = useRef(false);
  useEffect(
    () =>
      onWalkiePlayback((playing) => {
        if (!live.active) return;
        if (playing && !playbackHeld.current) {
          playbackHeld.current = true;
          wasMutedForPlayback.current = live.getSnapshot().muted;
          live.setMuted(true);
        } else if (!playing && playbackHeld.current) {
          playbackHeld.current = false;
          if (!wasMutedForPlayback.current) live.setMuted(false);
        }
      }),
    [live],
  );
  const releaseLiveMic = useCallback(() => {
    if (live.active && !wasMuted.current) live.setMuted(false);
  }, [live]);
  const replyToLead = useCallback(
    async (blob: Blob, durationSec: number) => {
      if (!techId) return;
      const m = await sendWalkie({
        from: "technician",
        technicianId: techId,
        jobId: id,
        blob,
        durationSec,
      });
      seenMsgs.current?.add(m.id);
      await reloadWalkie();
      haptic("success");
      setToast(`Sent to ${sup}`);
    },
    [techId, id, reloadWalkie, sup],
  );

  /** Same as a spoken yes. Falls back to direct API calls when no session is open. */
  const confirmDraft = async (draftId: string, noteId?: string) => {
    if (!noteId && live.active && live.sayYes()) return;
    setBusy(true);
    try {
      const r = (await enqueue({
        idempotencyKey: `commit-${draftId}`,
        type: "commit",
        jobId: id,
        payload: { draft_id: draftId, yes_quote: "tap: yes" },
        noteId,
      })) as { ok?: boolean; invoice_id?: string; error?: string } | null;
      if (!r) {
        setToast("Saved · will send when signal returns");
        return;
      }
      if (!r.ok || !r.invoice_id) {
        haptic("error");
        setToast(r.error ?? "Could not close the job");
        return;
      }
      await enqueue({
        idempotencyKey: `send-${r.invoice_id}`,
        type: "sendInvoice",
        jobId: id,
        payload: { invoice_id: r.invoice_id, channel: "whatsapp" },
      });
      await reload();
      router.push(`/job/${id}/done`);
    } finally {
      setBusy(false);
    }
  };

  const requestApprovalForNote = async (draftId: string, type: string) => {
    setBusy(true);
    await enqueue({
      idempotencyKey: `approval-${draftId}`,
      type: "approval",
      jobId: id,
      payload: {
        draft_id: draftId,
        type,
        reason_quote: "From offline voice note",
      },
    });
    setBusy(false);
    await reload();
  };

  const draftedNotes = notes.filter(
    (n) => n.jobId === id && n.status === "drafted",
  );
  const pendingNotes = notes.filter(
    (n) =>
      n.jobId === id && ["queued", "uploading", "failed"].includes(n.status),
  );

  // The whole conversation, like a chat app: everything saved on the job (every earlier
  // call, after reloads too), then this call's lines that haven't reached the server yet.
  const saved: TLine[] = (job?.transcript ?? [])
    .filter(
      (l) =>
        !(
          l.role === "system" &&
          (l.text.includes(" (voice): ") ||
                l.text.includes(" (photos): ") ||
                l.text.includes(" (asked): "))
        ),
    )
    .map((l, i) => ({
      id: `saved-${i}`,
      role: l.role,
      text: l.text,
      final: true,
      at: l.at,
    }));
  const savedKeys = new Set(saved.map((l) => `${l.role}|${l.at}`));
  const lines: TLine[] = [
    ...saved,
    ...s.lines.filter(
      (l) =>
        l.final === false ||
        ("pending" in l && l.pending) ||
        !savedKeys.has(`${l.role}|${l.at}`),
    ),
  ];

  const lastPendingId = [...lines]
    .reverse()
    .find((l) => "pending" in l && l.pending)?.id;

  // One timeline: the conversation plus walkie-talkie messages, in time order.
  const timeline = [
    ...lines
      .filter((l) => hasWords(l.text))
      .map((l) => ({ kind: "line" as const, at: l.at ?? "", line: l })),
    ...walkieMsgs.map((m) => ({
      kind: "msg" as const,
      at: m.createdAt,
      msg: m,
    })),
  ].sort((a, b) => (a.at && b.at ? a.at.localeCompare(b.at) : 0));
  const lastFromLead = [...walkieMsgs]
    .reverse()
    .find((m) => m.from === "supervisor");

  // Translate button: display-only, the stored conversation never changes.
  // Until the technician picks one, the chat is in the language of their profile.
  const [lang, setLang] = useTranslatePref(techId, hearLang);
  const [langOpen, setLangOpen] = useState(false);
  const greetName = me?.name ?? view?.technician?.name ?? "there";
  const greetKind: GreetingKind = offline ? (help ? "offline-help" : "offline") : help ? "help" : "job";
  const greeting = greetingEn(greetKind, greetName);
  // Built-in greetings (Hindi, Telugu and their English-letter forms) show at once, with no Gemini call.
  const builtIn = greetingIn(lang, greetKind, greetName);
  if (lang && builtIn) seedTranslation(lang, greeting, builtIn);
  // FieldNote speaks the chat language: a call that is on switches when it changes here.
  useEffect(() => {
    chatLangRef.current = lang;
    live.setChatLang(lang);
  }, [lang, live]);
  // …and the chat follows when the technician asks FieldNote to switch ("Telugu lo matladu").
  const switchAt = s.langSwitch?.at;
  useEffect(() => {
    if (s.langSwitch) setLang(s.langSwitch.lang);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [switchAt]);
  const toTranslate = [
    greeting,
    ...lines
      .filter(
        (l) =>
          l.final !== false &&
          !("pending" in l && l.pending) &&
          l.role !== "system" &&
          l.text.trim(),
      )
      .map((l) => l.text),
    ...walkieMsgs.map((m) => m.transcript || m.english).filter(Boolean),
  ];
  const { lookup: tr, loading: translating } = useTranslations(
    lang,
    toTranslate,
  );

  // Follow the conversation as it streams, unless the technician scrolled up to read.
  const lastLen = lines.length ? lines[lines.length - 1].text.length : 0;
  useEffect(() => {
    const el = streamRef.current;
    if (el && stick.current)
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [
    lines.length,
    lastLen,
    draftedNotes.length,
    pendingNotes.length,
    walkieMsgs.length,
  ]);

  const proposal =
    s.proposal ??
    (job?.draft && !committed && job.draft.source === "live"
      ? {
          draftId: job.draft.draftId,
          readback: job.draft.readback,
          totalInr: job.draft.totalInr,
          needsApproval: job.draft.needsApproval,
        }
      : undefined);
  const awaiting =
    job?.status === "awaiting_approval" || s.approval?.status === "pending";
  const approvalStatus = view?.approval?.status;

  // Feel the moments that matter without looking: the call connects, the supervisor decides.
  const decided = s.approval?.status ?? approvalStatus;
  const lastDecided = useRef(decided);
  useEffect(() => {
    const was = lastDecided.current;
    lastDecided.current = decided;
    if (was !== "pending") return;
    if (decided === "approved") haptic("success");
    else if (decided === "rejected") haptic("warning");
  }, [decided]);
  const lastStatus = useRef(s.status);
  useEffect(() => {
    const was = lastStatus.current;
    lastStatus.current = s.status;
    if (was === "connecting" && s.status === "listening") haptic("success");
    else if (s.status === "error" && was !== "error") haptic("error");
  }, [s.status]);
  const canSend =
    !!proposal &&
    !proposal.needsApproval &&
    !awaiting &&
    !committed &&
    !offline;
  const anyUpdate = s.updates.ticket || !!committed;
  const updates = {
    ticket: s.updates.ticket || !!committed,
    stock: s.updates.stock || !!committed,
    invoice: s.updates.invoice || !!committed,
    customer: s.updates.customer || job?.status === "closed",
  };

  const status = (() => {
    if (offline)
      return recording
        ? { text: `Recording · ${clock(recSec)}`, tone: "offline" as const }
        : { text: "No signal", tone: "offline" as const };
    if (job?.status === "closed")
      return { text: "Bill sent", tone: "done" as const };
    if (typing && liveActive && s.status !== "connecting")
      return {
        text: `${s.status === "speaking" ? "Speaking" : "Typing"} · ${clock(elapsed)}`,
        tone: "live" as const,
      };
    if (s.muted && liveActive)
      return { text: `Paused · ${clock(elapsed)}`, tone: "idle" as const };
    switch (s.status) {
      case "connecting":
        return { text: "Connecting…", tone: "live" as const };
      case "listening":
        // Show what Auto is doing about the room, briefly.
        return {
          text:
            micMode !== "hold" && s.room.reason === "voices"
              ? `Listening to you only · ${clock(elapsed)}`
              : micMode !== "hold" && s.room.reason === "machine"
                ? `Listening · noise filtered · ${clock(elapsed)}`
                : `Listening · ${clock(elapsed)}`,
          tone: "live" as const,
        };
      case "speaking":
        return { text: `Speaking · ${clock(elapsed)}`, tone: "live" as const };
      case "thinking":
        return { text: `Working · ${clock(elapsed)}`, tone: "live" as const };
      case "waiting_approval":
        return {
          text: `Waiting for ${sup} · ${clock(elapsed)}`,
          tone: "offline" as const,
        };
      case "error":
        return { text: "Voice unavailable", tone: "error" as const };
      default:
        return { text: committed ? "Saved" : "Ready", tone: "idle" as const };
    }
  })();

  const orbActive = (liveActive && !offline) || recording;
  const glowTone: GlowTone = offline ? "offline" : committed ? "done" : "live";

  if (!view || !job) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md items-center justify-center px-4 text-sm text-white/50">
        Loading job…
      </main>
    );
  }

  return (
    <main className="relative mx-auto flex h-dvh max-w-md flex-col overflow-hidden text-white">
      <BottomGlow
        tone={glowTone}
        level={liveActive || recording ? glowLevel : undefined}
        intensity={liveActive || recording ? 1 : 0.6}
      />

      {/* Title bar */}
      <header className="relative z-20 grid grid-cols-[96px_1fr_96px] items-center gap-1 px-3 pt-[max(env(safe-area-inset-top),10px)]">
        <Link
          href="/"
          aria-label="Back to today"
          className="grid h-11 w-11 place-items-center rounded-full text-white transition hover:bg-white/10 active:bg-white/15"
        >
          <Icon icon={ArrowLeftIcon} size={22} />
        </Link>
        <div className="flex min-w-0 flex-col items-center leading-tight">
          <span className="inline-flex items-center gap-1.5 text-[15px] font-semibold tracking-[-0.01em]">
            <Icon
              icon={AudioLinesIcon}
              size={16}
              play={liveActive}
              className="text-[#8AB4FF]"
            />{" "}
            FieldNote Live
          </span>
          {/* No overflow clipping here: the live dot's pulse ring spreads past the dot. Only the text truncates. */}
          <span className="mt-0.5 inline-flex min-w-0 max-w-full items-center gap-2 px-1.5 text-[12px] text-white/55">
            <span
              className={cn(
                "h-1.5 w-1.5 shrink-0 rounded-full",
                status.tone === "live"
                  ? "live-dot bg-live"
                  : status.tone === "offline"
                    ? "bg-offline"
                    : status.tone === "done"
                      ? "bg-done"
                      : status.tone === "error"
                        ? "bg-danger"
                        : "bg-white/35",
              )}
            />
            <span className="tabular truncate">{status.text}</span>
          </span>
        </div>
        <div className="relative flex items-center justify-end gap-1">
          <button
            type="button"
            aria-label={
              lang
                ? `Showing ${TARGETS[lang].label}. Change language`
                : "Translate conversation"
            }
            aria-expanded={langOpen}
            onClick={() => setLangOpen((o) => !o)}
            className={cn(
              "relative grid h-11 w-11 place-items-center rounded-full transition active:bg-white/15",
              lang
                ? "bg-[#8AB4FF]/15 text-[#8AB4FF]"
                : "text-white hover:bg-white/10",
            )}
          >
            <TranslateGlyph />
            {lang && (
              <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 rounded-full bg-[#8AB4FF] px-1.5 text-[9px] font-bold leading-[14px] text-[#0B0B10]">
                {TARGETS[lang].short}
              </span>
            )}
          </button>
          <button
            type="button"
            aria-label="More"
            onClick={() => setMoreOpen(true)}
            className="grid h-11 w-11 place-items-center rounded-full text-white transition hover:bg-white/10 active:bg-white/15"
          >
            <Icon icon={MenuIcon} size={22} play={moreOpen} />
          </button>
          <LanguageMenu
            open={langOpen}
            value={lang}
            codes={langCodes}
            loading={translating}
            onChoose={(t) => {
              setLang(t);
              setLangOpen(false);
            }}
            onClose={() => setLangOpen(false)}
          />
        </div>
      </header>

      {/* Which job this conversation is about, always in view. Tap for job details.
          Once the conversation starts it folds into a small chip, to give the chat the room. */}
      {timeline.length > 0 || liveActive ? (
        <div className="relative z-10 flex justify-center px-4 pb-1.5">
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className="inline-flex max-w-full items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.05] py-1 pl-1 pr-3 text-[13px] transition active:scale-[0.98]"
          >
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gradient-to-b from-[#4A82FF] to-signal text-white">
              <Icon
                icon={applianceIcon(help ? "help" : job.appliance.type)}
                size={13}
                play={liveActive || undefined}
              />
            </span>
            <span className="truncate font-semibold">
              {job.appliance.label}
            </span>
            {!help && <span className="shrink-0 text-white/50">· #{job.number}</span>}
            {view.customer && (
              <span className="truncate text-white/50">
                · {view.customer.name}
              </span>
            )}
            <Icon
              icon={ChevronRightIcon}
              size={14}
              className="shrink-0 text-white/35"
            />
          </button>
        </div>
      ) : (
        <div className="relative z-10 px-4 pb-2 pt-1">
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className="flex w-full items-center gap-3 rounded-[22px] border border-white/[0.08] bg-white/[0.05] py-2 pl-2 pr-3 text-left transition active:scale-[0.99]"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-b from-[#4A82FF] to-signal text-white shadow-[0_8px_18px_-10px_rgba(51,112,247,0.9)]">
              <Icon
                icon={applianceIcon(help ? "help" : job.appliance.type)}
                size={20}
                play={liveActive || undefined}
              />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[14px] font-semibold tracking-[-0.01em]">
                {job.appliance.label}
                {job.appliance.brand ? (
                  <span className="font-medium text-white/55">
                    {" "}
                    · {job.appliance.brand}
                    {job.appliance.model ? ` ${job.appliance.model}` : ""}
                  </span>
                ) : null}
              </span>
              <span className="mt-0.5 block truncate text-[12px] text-white/50">
                {help ? "Not a job · any appliance · FieldNote guides you" : `Job #${job.number}`}
                {crewMates.length > 0 && (
                  <span className="font-semibold text-[#8AB4FF]">
                    {" "}
                    · with {crewMates.map((t) => t.name).join(" & ")}
                  </span>
                )}
                {help ? "" : ` · ${job.area}`}
                {view.customer ? ` · ${view.customer.name}` : ""}
                {job.complaint ? ` · ${job.complaint}` : ""}
              </span>
            </span>
            <Icon
              icon={ChevronRightIcon}
              size={16}
              className="shrink-0 text-white/35"
            />
          </button>
        </div>
      )}
      {s.camera !== "off" && liveActive && (
        <CameraPanel
          live={live}
          starting={s.camera === "starting"}
          facing={s.facing}
          logged={s.findingsLogged}
          paused={s.muted}
          guide={s.guide}
          onGuide={(on) => live.setGuide(on)}
          onClose={() => live.stopCamera()}
          onFlip={() => void live.flipCamera()}
        />
      )}
      {lang && (
        <div className="relative z-10 flex justify-center px-4 pb-1">
          <button
            type="button"
            onClick={() => setLangOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#8AB4FF]/10 px-3 py-1 text-[12px] font-medium text-[#8AB4FF]"
          >
            Showing {TARGETS[lang].label}
            {translating
              ? " · translating…"
              : " · tap a message for the original"}
          </button>
        </div>
      )}
      <div className="relative z-10 px-4">
        <OfflineBanner dark onOpen={() => setQueueOpen(true)} />
      </div>

      {/* Conversation */}
      <div
        ref={streamRef}
        onScroll={() => {
          const el = streamRef.current;
          if (el)
            stick.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
        className="relative z-10 min-h-0 flex-1 overflow-y-auto px-4 pb-3 pt-3"
      >
        <div className="flex flex-col gap-2.5">
          {/* Opening prompt only before any conversation; once there is one (live or saved), the agent's own greeting is in it. */}
          {!lines.length && (
            <Bubble role="agent" text={greeting} translated={tr(greeting)} />
          )}
          {!s.lines.length && !lines.length && !committed && (
            <p className="px-1 text-[13px] text-white/45">
              Speak in {listNames(langCodes)}.
            </p>
          )}
          {timeline.map((item) => {
            if (item.kind === "msg") {
              const m = item.msg;
              return (
                <MessageBubble
                  key={m.id}
                  m={m}
                  dark
                  mine={m.from === "technician" && m.technicianId === techId}
                  autoPlay={m.id === autoPlayId}
                  listenLang={
                    m.from === "technician" && m.technicianId === techId
                      ? undefined
                      : hearLang
                  }
                  translated={
                    !(m.from === "technician" && m.technicianId === techId) &&
                    hearLang &&
                    m.translations?.[hearLang]
                      ? undefined
                      : tr(m.transcript || m.english)
                  }
                  footer={
                    m.id === lastFromLead?.id && !offline ? (
                      <HoldToTalk
                        dark
                        size="sm"
                        label="Hold to reply"
                        onStart={holdLiveMic}
                        onEnd={releaseLiveMic}
                        onRecorded={replyToLead}
                      />
                    ) : undefined
                  }
                />
              );
            }
            const l = item.line;
            // Heard but not answered yet: only a "listening" bubble, never the words
            // (if FieldNote ignores it as background, it simply goes away).
            if ("pending" in l && l.pending) {
              return l.id === lastPendingId ? (
                <ListeningBubble key={l.id} />
              ) : null;
            }
            return l.role === "system" ? (
              <p
                key={l.id}
                className="self-center rounded-full bg-white/[0.08] px-3 py-1 text-[12px] text-white/60"
              >
                {l.text}
              </p>
            ) : (
              <Bubble
                key={l.id}
                role={l.role}
                text={l.text}
                translated={l.final === false ? undefined : tr(l.text)}
                partial={l.final === false}
                faded={false}
              />
            );
          })}

          {s.status === "error" && s.error && !offline && (
            <p className="px-1 text-sm text-red-400">{s.error}</p>
          )}

          {pendingNotes.map((n) => (
            <div
              key={n.id}
              className="flex items-center gap-2.5 self-end rounded-2xl rounded-br-md bg-amber-400/15 px-4 py-3 text-[15px] text-amber-200"
            >
              <Icon icon={MicIcon} size={16} play={n.status === "uploading"} />
              Voice note · {Math.round(n.durationSec)} s ·{" "}
              {n.status === "uploading" ? "syncing…" : "waiting for signal"}
            </div>
          ))}

          {draftedNotes.map((n) => {
            const p = n.proposal;
            if (!p?.ok || !p.draft_id) {
              return (
                <Bubble
                  key={n.id}
                  role="agent"
                  text={
                    p?.say_next ??
                    n.lastError ??
                    "I couldn't read that note. Please tell me again."
                  }
                />
              );
            }
            return (
              <div
                key={n.id}
                className="max-w-[88%] self-start rounded-2xl rounded-bl-md border border-white/10 bg-white/[0.07] px-4 py-3"
              >
                <p className="text-[12px] font-medium text-white/55">
                  From your offline note
                </p>
                <p className="mt-1 text-[16px] font-semibold tracking-[-0.01em]">
                  {p.readback}
                </p>
                {p.needs_approval ? (
                  <ActionButton
                    className="mt-3"
                    tone="blue"
                    disabled={busy || awaiting}
                    onClick={() =>
                      requestApprovalForNote(
                        p.draft_id!,
                        p.approval_type ?? "discount",
                      )
                    }
                  >
                    <Icon icon={StampIcon} size={17} play={awaiting} />
                    {awaiting ? `Sent to ${sup}` : `Send to ${sup}`}
                  </ActionButton>
                ) : (
                  <ActionButton
                    className="mt-3"
                    tone="green"
                    disabled={busy || offline}
                    onClick={() => confirmDraft(p.draft_id!, n.id)}
                  >
                    <Icon icon={SendIcon} size={17} play={busy} />
                    Confirm · send bill
                  </ActionButton>
                )}
              </div>
            );
          })}

          {anyUpdate && (
            <div className="self-stretch pt-1">
              <FourUpdates dark updates={updates} />
            </div>
          )}
        </div>
      </div>

      {/* Bill, pinned above the controls */}
      {proposal && !committed && !offline && (
        <div className="relative z-10 mx-4 mb-3 rounded-2xl border border-white/10 bg-white/[0.08] px-4 py-3 backdrop-blur-md">
          {awaiting ? (
            <ApprovalWait
              since={s.approval?.since}
              readback={proposal.readback}
              sup={sup}
              demoSec={view?.approvalRules?.demoAutoApproveSec ?? 0}
              held={!!s.approval?.held || !!view?.approval?.heldAt}
            />
          ) : (
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[16px] font-semibold tracking-[-0.01em]">
                  {proposal.readback}
                </p>
                <p className="text-[13px] text-white/55">
                  {(s.approval?.auto ?? view?.approval?.auto) === "timeout"
                    ? `No answer from ${sup} · normal price`
                    : (s.approval?.auto ?? view?.approval?.auto) === "demo"
                      ? "Auto-approved (demo mode)"
                      : approvalStatus === "rejected"
                    ? `${Sup} rejected the request`
                    : approvalStatus === "approved"
                      ? `${Sup} approved`
                      : proposal.needsApproval
                        ? supName ? `Needs ${supName}'s approval` : "Needs supervisor approval"
                        : "Say “yes” or tap to send"}
                </p>
              </div>
              {canSend && (
                <ActionButton
                  tone="blue"
                  disabled={busy}
                  onClick={() => confirmDraft(proposal.draftId)}
                >
                  <Icon icon={SendIcon} size={16} play={busy} /> Send bill
                </ActionButton>
              )}
            </div>
          )}
        </div>
      )}

      {/* Controls */}
      {/* Loud room: offer the mode that copes best. */}
      {liveActive &&
        !offline &&
        !typing &&
        (s.suggestHold || s.echoStrong) &&
        micMode !== "hold" && (
          <div className="relative z-10 mx-4 mb-2 flex items-center gap-3 rounded-2xl border border-amber-300/20 bg-amber-400/10 px-3 py-2 text-[13px] text-amber-100">
            <span className="min-w-0 flex-1">
              {s.suggestHold
                ? "Too loud to hear you clearly. Hold the phone close, or hold to talk."
                : "FieldNote's voice is echoing back in this room. Turn the volume down, or hold to talk."}
            </span>
            <button
              type="button"
              onClick={() => setMicMode("hold")}
              className="h-8 shrink-0 rounded-full bg-amber-300 px-3 text-[12px] font-semibold text-[#0B0B10] active:scale-95"
            >
              Hold to talk
            </button>
          </div>
        )}
      {/* Stuck on the repair: show FieldNote on camera. */}
      {!committed &&
        !offline &&
        !typing &&
        s.camera === "off" &&
        s.status !== "connecting" && (
          <div className="relative z-10 flex justify-center pb-2">
            <button
              type="button"
              onClick={showCamera}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-white/10 bg-white/[0.08] px-4 text-[13px] font-semibold text-white backdrop-blur transition active:scale-95"
            >
              <CameraGlyph size={16} />
              {liveActive ? "Show FieldNote the problem" : "Get help on camera"}
            </button>
          </div>
        )}
      {/* Billed: the chat with the supervisor goes on, and the orb stays for FieldNote. */}
      {committed && !offline && !typing && (
        <div className="relative z-10 px-6 pb-3">
          <div className="flex w-full flex-col gap-2">
          {/* The job is billed, but the chat with the supervisor goes on. */}
          <HoldToTalk
            dark
            size="lg"
            className="w-full"
            label={`Hold to talk to ${sup}`}
            onStart={holdLiveMic}
            onEnd={releaseLiveMic}
            onRecorded={replyToLead}
          />
          <div className="flex w-full gap-2">
            {s.whatsappUrl && (
              <a
                href={s.whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-white font-semibold text-ink shadow-[0_10px_24px_-12px_rgba(255,255,255,0.35)]"
              >
                <WhatsAppIcon size={22} /> WhatsApp
              </a>
            )}
            <Link
              href={`/job/${id}/done`}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-white/10 font-semibold text-white"
            >
              <Icon icon={ReceiptTextIcon} size={18} /> View close-out
            </Link>
          </div>
          </div>
        </div>
      )}
      <nav
        className={cn(
          "relative z-10 flex items-center justify-center gap-6 pb-[max(env(safe-area-inset-bottom),16px)] pt-1",
          typing && !offline ? "px-3" : "px-6",
        )}
      >
        {typing && !offline ? (
          <Composer
            inputRef={inputRef}
            value={draft}
            onChange={setDraft}
            onSend={sendDraft}
            onVoice={backToVoice}
            onEnd={liveActive ? () => void live.stop("user") : undefined}
            level={glowLevel}
            active={liveActive}
            thinking={s.status === "connecting" || s.status === "thinking"}
          />
        ) : (
          <>
            <div className="flex w-16 justify-center">
              {offline && recording ? (
                <CallButton label="Discard" onClick={discardRecording}>
                  <Icon icon={XIcon} size={24} />
                </CallButton>
              ) : !offline && s.status !== "connecting" ? (
                <CallButton label="Type" onClick={openTyping}>
                  <KeyboardGlyph />
                </CallButton>
              ) : null}
            </div>
            <div className="flex flex-col items-center gap-1">
              <button
                type="button"
                onClick={
                  offline
                    ? () =>
                        void (recording ? stopRecording() : startRecording())
                    : holdMode
                      ? undefined
                      : liveActive
                        ? // Tap while listening pauses the mic (the call stays open); tap again to resume.
                          () => live.setMuted(!s.muted)
                        : () => startLive()
                }
                // Hold-to-talk mode: the orb is the talk button while the call is on.
                {...(holdMode
                  ? {
                      onPointerDown: (
                        e: React.PointerEvent<HTMLButtonElement>,
                      ) => {
                        e.currentTarget.setPointerCapture(e.pointerId);
                        haptic("press");
                        live.setHeld(true);
                      },
                      onPointerUp: () => {
                        haptic("release");
                        live.setHeld(false);
                      },
                      onPointerCancel: () => live.setHeld(false),
                      onContextMenu: (e: React.MouseEvent) =>
                        e.preventDefault(),
                    }
                  : {})}
                disabled={!offline && s.status === "connecting"}
                aria-label={
                  offline
                    ? recording
                      ? "Save voice note"
                      : "Record voice note"
                    : holdMode
                      ? "Hold to talk"
                      : liveActive
                        ? s.muted
                          ? "Resume listening"
                          : "Pause listening"
                        : "Start talking"
                }
                aria-pressed={
                  liveActive && !offline && !holdMode ? s.muted : undefined
                }
                className={cn(
                  "relative h-24 w-24 touch-none select-none rounded-full outline-none transition-transform focus-visible:ring-4 focus-visible:ring-white/30 active:scale-95",
                  holdMode && s.held && "scale-110",
                )}
              >
                <Strands
                  level={orbActive ? glowLevel : undefined}
                  listening={
                    s.status === "connecting" || s.status === "thinking"
                  }
                  energy={orbActive ? (s.muted ? 0.15 : 0.45) : 0.3}
                  colors={offline ? AMBER : voice.colors}
                  glassSize={1.15}
                  interactive={false}
                />
                {/* Pause / resume, right on the orb. */}
                {liveActive && !offline && !holdMode && (
                  <AnimatePresence initial={false} mode="wait">
                    {s.muted ? (
                      <motion.span
                        key="paused"
                        aria-hidden
                        className="pointer-events-none absolute inset-0 grid place-items-center"
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.8 }}
                        transition={{ duration: 0.18 }}
                      >
                        <span className="grid h-11 w-11 place-items-center rounded-full bg-white/90 text-[#0B0B10] shadow-lg">
                          <PlayGlyph size={18} />
                        </span>
                      </motion.span>
                    ) : (
                      <motion.span
                        key="listening"
                        aria-hidden
                        className="pointer-events-none absolute -bottom-0.5 -right-0.5 grid h-8 w-8 place-items-center rounded-full border border-white/15 bg-[#17171F]/90 text-white shadow-lg backdrop-blur"
                        initial={{ opacity: 0, scale: 0.6 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.6 }}
                        transition={{ duration: 0.18 }}
                      >
                        <svg
                          width="12"
                          height="12"
                          viewBox="0 0 24 24"
                          fill="currentColor"
                        >
                          <rect x="5" y="4" width="5" height="16" rx="1.5" />
                          <rect x="14" y="4" width="5" height="16" rx="1.5" />
                        </svg>
                      </motion.span>
                    )}
                  </AnimatePresence>
                )}
              </button>
              <span className="text-[12px] font-medium text-white/60">
                {offline
                  ? recording
                    ? "Tap to save"
                    : "Tap to record"
                  : holdMode
                    ? s.held
                      ? "Listening · let go to send"
                      : "Hold to talk"
                    : liveActive
                      ? s.muted
                        ? "Paused · tap to resume"
                        : "Listening · tap to pause"
                      : s.status === "connecting"
                        ? "Connecting…"
                        : "Tap to talk"}
              </span>
            </div>
            <div className="flex w-16 justify-center">
              {!offline && liveActive ? (
                <CallButton
                  label="End"
                  tone="red"
                  onClick={() => void live.stop("user")}
                >
                  <Icon icon={XIcon} size={24} />
                </CallButton>
              ) : !offline ? (
                <CallButton label="Photos" onClick={() => setMediaOpen(true)}>
                  <PhotosGlyph size={24} />
                </CallButton>
              ) : null}
            </div>
          </>
        )}
      </nav>

      {toast && (
        <div className="fixed inset-x-6 bottom-32 z-50 mx-auto max-w-sm rounded-full bg-ink/85 px-5 py-3 text-center text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
      <MediaSheet
        open={mediaOpen}
        onClose={() => setMediaOpen(false)}
        technicianId={techId}
        jobId={id}
        supervisorName={supName}
        onSent={(m) => {
          seenMsgs.current?.add(m.id);
          stick.current = true;
          void reloadWalkie();
          setToast(`Sent to ${sup}`);
        }}
      />
      <MoreSheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        job={help ? "Camera help · not a job" : `Job #${job.number} · ${job.appliance.label} · ${job.area}`}
        customer={
          view.customer
            ? `${view.customer.name}${view.customer.isRepeat ? " · repeat customer" : ""}`
            : undefined
        }
        bargeIn={s.lastBargeIn}
        voice={voice}
        voiceNote={liveActive ? "Changes apply from your next call" : undefined}
        onVoices={() => {
          setMoreOpen(false);
          setVoicesOpen(true);
        }}
        talk={
          offline ? undefined : (
            <div className="flex flex-col gap-2">
              <HoldToTalk
                dark
                size="lg"
                className="w-full"
                label={`Hold to talk to ${sup}`}
                onStart={holdLiveMic}
                onEnd={releaseLiveMic}
                onRecorded={replyToLead}
              />
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setMediaOpen(true);
                }}
                className="flex h-12 items-center justify-center gap-2 rounded-full border border-white/10 bg-white/[0.06] text-[15px] font-semibold text-white transition active:scale-[0.98]"
              >
                <PhotosGlyph size={18} /> Send photos or video
              </button>
            </div>
          )
        }
        onQueue={() => {
          setMoreOpen(false);
          setQueueOpen(true);
        }}
        micMode={micMode}
        room={liveActive ? s.room : undefined}
        onListening={() => {
          setMoreOpen(false);
          setListenOpen(true);
        }}
      />
      <ListeningSheet
        open={listenOpen}
        mode={micMode}
        info={s.micInfo}
        room={liveActive ? s.room : undefined}
        onChoose={setMicMode}
        onClose={() => setListenOpen(false)}
      />
      <QueueSheet dark open={queueOpen} onClose={() => setQueueOpen(false)} />
      <VoicePicker
        open={voicesOpen}
        current={voice.id}
        onChoose={setVoice}
        onClose={() => setVoicesOpen(false)}
      />
    </main>
  );
}

/** Offline palette for the orb: warm ambers instead of the Siri blues. */
const AMBER = [
  "#b45309",
  "#d97706",
  "#f59e0b",
  "#fde7b0",
  "#fbbf24",
  "#ea580c",
  "#9a3412",
];

/** What the live agent is told when the supervisor's voice message lands mid-call. */
function relayText(m: VoiceMessage, lang?: string) {
  // Already translated into his language: pass that on rather than the original words.
  const said =
    (lang && m.lang !== lang ? m.translations?.[lang] : undefined) ||
    m.transcript ||
    m.english ||
    "a voice message";
  return [
    `WALKIE-TALKIE MESSAGE from ${m.from === "technician" ? `${m.fromName}, who is working this job with him` : "the supervisor"}${isBroadcast(m.technicianId) ? " to the whole team" : ""}: "${said}"${m.english && m.english !== said ? ` (gist: ${m.english})` : ""}.`,
    m.notes.length ? `Already noted on the job: ${m.notes.join("; ")}.` : "",
    m.decision
      ? `This ${m.decision.status} the pending request; the decision follows separately.`
      : "",
    "This message is NOT an approval or rejection, even if it sounds like one: never tell the technician the request is approved or rejected because of it. Only a message starting with SUPERVISOR DECISION decides.",
    `Tell the technician what ${m.from === "technician" ? m.fromName : "the supervisor"} said in one or two short sentences in his language, then carry on. If it changes the bill, call propose_close_out again.`,
  ]
    .filter(Boolean)
    .join(" ");
}

const clock = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

/** Agent on the left, technician on the right, in whatever script was spoken. */
function Bubble({
  role,
  text,
  translated,
  partial,
  faded,
}: {
  role: "agent" | "technician";
  text: string;
  /** Display translation; the original stays one tap away. */
  translated?: string;
  partial?: boolean;
  faded?: boolean;
}) {
  const tech = role === "technician";
  const [showOriginal, setShowOriginal] = useState(false);
  const hasTr = !!translated && translated.trim() !== text.trim();
  const body = (
    <>
      {hasTr && !showOriginal ? translated : text}
      {partial && (
        <span
          aria-hidden
          className={cn(
            "ml-1 inline-block h-[1em] w-[2px] translate-y-[2px] animate-pulse rounded-full",
            tech ? "bg-white" : "bg-[#8AB4FF]",
          )}
        />
      )}
      {hasTr && showOriginal && (
        <span
          className={cn(
            "mt-1 block text-[11px] font-semibold",
            tech ? "text-white/65" : "text-white/45",
          )}
        >
          Original
        </span>
      )}
    </>
  );
  const cls = cn(
    "max-w-[85%] whitespace-pre-wrap break-words rounded-[20px] px-4 py-2.5 text-left text-[16px] leading-snug",
    tech
      ? "self-end rounded-br-md bg-signal text-white"
      : "self-start rounded-bl-md bg-white/[0.09] text-white",
    faded && "opacity-60",
  );
  // Translated bubbles are tappable: tap to see exactly what was said, tap again to go back.
  return hasTr ? (
    <button
      type="button"
      onClick={() => setShowOriginal((o) => !o)}
      className={cls}
      aria-label={showOriginal ? "Show translation" : "Show original"}
    >
      {body}
    </button>
  ) : (
    <p className={cls}>{body}</p>
  );
}

function TranslateGlyph() {
  return (
    <svg
      aria-hidden
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m5 8 6 6" />
      <path d="m4 14 6-6 2-3" />
      <path d="M2 5h12" />
      <path d="M7 2h1" />
      <path d="m22 22-5-10-5 10" />
      <path d="M14 18h6" />
    </svg>
  );
}

/** Pick the language the conversation is shown in. "Original" shows exactly what was said. */
/** "Telugu, Hindi or English" */
function listNames(codes: string[]) {
  const n = codes.map((c) => langByCode(c)?.name ?? c);
  return n.length > 1
    ? `${n.slice(0, -1).join(", ")} or ${n[n.length - 1]}`
    : n[0];
}

function LanguageMenu({
  open,
  value,
  codes,
  loading,
  onChoose,
  onClose,
}: {
  open: boolean;
  value: TranslateTarget | null;
  codes: string[];
  loading: boolean;
  onChoose: (t: TranslateTarget | null) => void;
  onClose: () => void;
}) {
  const options: [TranslateTarget | null, string, string, string][] = [
    [null, "Original", "Exactly as it was said", "Aa"],
    // Both forms of each language the technician works in (and the current one, even if since turned off).
    ...[
      ...variantsFor(codes),
      ...(value &&
      TARGETS[value] &&
      !variantsFor(codes).some((v) => v.id === value)
        ? [TARGETS[value]]
        : []),
    ].map(
      (v) =>
        [v.id, v.label, v.sub, v.short] as [
          TranslateTarget,
          string,
          string,
          string,
        ],
    ),
  ];
  return (
    <Sheet
      dark
      open={open}
      onClose={onClose}
      title="Show conversation in"
      subtitle={
        loading
          ? "Translating…"
          : "Only changes what you see. What was said is kept."
      }
    >
      {options.map(([k, label, sub, short]) => (
        <SheetButton
          key={label}
          dark
          role="menuitemradio"
          aria-checked={value === k}
          selected={value === k}
          onClick={() => onChoose(k)}
          icon={
            <span className="text-[12px] font-bold leading-none">{short}</span>
          }
          iconClass={value === k ? "bg-[#8AB4FF]/20 text-[#8AB4FF]" : undefined}
          title={label}
          sub={sub}
          trailing={<RadioDot dark on={value === k} />}
        />
      ))}
    </Sheet>
  );
}

/** Round call control with a label underneath, like a phone call screen. */
function CallButton({
  label,
  onClick,
  children,
  tone = "neutral",
  pressed,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  tone?: "neutral" | "red" | "amber";
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      className="flex flex-col items-center gap-1.5 text-[12px] font-medium text-white/60"
    >
      <span
        className={cn(
          "grid h-14 w-14 place-items-center rounded-full transition active:scale-95",
          tone === "red" &&
            "bg-[#E5484D] text-white shadow-[0_10px_24px_-10px_rgba(229,72,77,0.7)]",
          tone === "amber" &&
            "bg-[#F5A524] text-white shadow-[0_10px_24px_-10px_rgba(245,165,36,0.7)]",
          tone === "neutral" &&
            (pressed ? "bg-white text-ink" : "bg-white/[0.12] text-white"),
        )}
      >
        {children}
      </span>
      {label}
    </button>
  );
}

function ActionButton({
  tone,
  onClick,
  disabled,
  className,
  children,
}: {
  tone: "blue" | "green";
  onClick: () => void;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-[14px] font-semibold text-white transition active:scale-[0.98] disabled:opacity-50",
        tone === "blue" ? "bg-signal" : "bg-done",
        className,
      )}
    >
      {children}
    </button>
  );
}

function KeyboardGlyph({ size = 24 }: { size?: number }) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="2" y="5" width="20" height="14" rx="3" />
      <path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 12.5h.01M18 12.5h.01M10 12.5h4M8 16h8" />
    </svg>
  );
}

/**
 * Type bar for when talking isn't practical (noisy site, customer nearby).
 * Enter sends; the agent still answers out loud and in a bubble.
 */
function Composer({
  inputRef,
  value,
  onChange,
  onSend,
  onVoice,
  onEnd,
  level,
  active,
  thinking,
}: {
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onVoice: () => void;
  onEnd?: () => void;
  level: () => number;
  active: boolean;
  thinking: boolean;
}) {
  const canSend = value.trim().length > 0;
  return (
    <div className="flex w-full min-w-0 items-end gap-2 pb-1">
      <button
        type="button"
        onClick={onVoice}
        aria-label="Talk instead"
        className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full bg-white/[0.06] outline-none focus-visible:ring-2 focus-visible:ring-white/40"
      >
        <Strands
          level={active ? level : undefined}
          listening={thinking}
          energy={0.25}
          glassSize={1.15}
          interactive={false}
        />
        <span className="absolute inset-0 grid place-items-center text-white">
          <Icon icon={MicIcon} size={18} />
        </span>
      </button>
      <div className="flex min-h-12 min-w-0 flex-1 items-end rounded-[24px] border border-white/10 bg-white/[0.08] pl-4 pr-1.5 backdrop-blur-md focus-within:border-white/25">
        <textarea
          ref={inputRef}
          rows={1}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            const t = e.target;
            t.style.height = "auto";
            t.style.height = `${Math.min(t.scrollHeight, 120)}px`;
          }}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              onSend();
              e.currentTarget.style.height = "auto";
            }
          }}
          enterKeyHint="send"
          placeholder="Type what you did…"
          aria-label="Message FieldNote"
          className="max-h-[120px] min-h-12 w-0 min-w-0 flex-1 resize-none bg-transparent py-3 text-[16px] leading-6 text-white outline-none placeholder:text-white/40"
        />
        <button
          type="button"
          onClick={() => {
            onSend();
            if (inputRef.current) inputRef.current.style.height = "auto";
          }}
          disabled={!canSend}
          aria-label="Send"
          className={cn(
            "mb-1.5 grid h-9 w-9 shrink-0 place-items-center rounded-full transition active:scale-95",
            canSend ? "bg-signal text-white" : "bg-white/[0.08] text-white/35",
          )}
        >
          <Icon icon={SendIcon} size={16} play={canSend} />
        </button>
      </div>
      {onEnd && (
        <button
          type="button"
          onClick={onEnd}
          aria-label="End"
          className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#E5484D] text-white transition active:scale-95"
        >
          <Icon icon={XIcon} size={20} />
        </button>
      )}
    </div>
  );
}

function MoreSheet({
  open,
  onClose,
  job,
  customer,
  bargeIn,
  onQueue,
  talk,
  voice,
  voiceNote,
  onVoices,
  micMode,
  onListening,
  room,
}: {
  talk?: React.ReactNode;
  voice: Voice;
  voiceNote?: string;
  onVoices: () => void;
  open: boolean;
  onClose: () => void;
  job: string;
  customer?: string;
  bargeIn?: { stopMs: number; speechToStopMs: number | null };
  onQueue: () => void;
  micMode: MicMode;
  onListening: () => void;
  room?: LiveRoom;
}) {
  const conn = useConnectivity();
  return (
    <Sheet
      dark
      open={open}
      onClose={onClose}
      title={job}
      subtitle={
        <>
          {customer}
          {bargeIn && (
            <span className="mt-1 block text-xs text-white/45">
              Last interruption stopped the voice in{" "}
              {bargeIn.speechToStopMs != null
                ? `${bargeIn.speechToStopMs} ms`
                : `${bargeIn.stopMs} ms`}
            </span>
          )}
        </>
      }
    >
      {talk && <div className="mb-1 mt-2">{talk}</div>}
      <SheetButton
        dark
        onClick={onVoices}
        icon={<VoiceSwatch voice={voice} size={36} />}
        iconClass="bg-transparent"
        title="Choose voice"
        sub={`Current: ${voice.name} · ${voice.gender === "female" ? "Female" : "Male"}, ${voice.style.toLowerCase()}${voiceNote ? ` · ${voiceNote}` : ""}`}
        trailing={
          <Icon icon={ChevronRightIcon} size={18} className="text-white/40" />
        }
      />
      <SheetButton
        dark
        onClick={onListening}
        icon={<EarGlyph />}
        iconClass="bg-[#8AB4FF]/15 text-[#8AB4FF]"
        title="Listening"
        sub={
          micMode === "auto" && room
            ? `Auto · ${ROOM_TEXT[room.reason]}`
            : `${MIC_MODES[micMode].title} · ${MIC_MODES[micMode].short}`
        }
        trailing={
          <Icon icon={ChevronRightIcon} size={18} className="text-white/40" />
        }
      />
      <SheetLabel
        dark
        icon={<Icon icon={WifiOffIcon} size={17} />}
        iconClass="bg-amber-400/15 text-amber-300"
        title="Offline mode"
        sub="Notes wait on the phone and sync when signal is back"
        trailing={
          <Switch
            dark
            tone="offline"
            checked={conn.offlineMode}
            onChange={setOfflineMode}
          />
        }
      />
      <SheetButton
        dark
        onClick={onQueue}
        icon={<Icon icon={HistoryIcon} size={17} />}
        title="Offline queue"
      />
    </Sheet>
  );
}

function ApprovalWait({
  since,
  readback,
  sup,
  demoSec,
  held,
}: {
  since?: number;
  readback: string;
  sup: string;
  /** Demo auto-approve: seconds after the request (0 is off). */
  demoSec: number;
  /** Nobody answered in time and the bill can't fall back to the normal price. */
  held: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const sec = since ? Math.floor((now - since) / 1000) : 0;
  return (
    <div>
      <p className="text-[16px] font-semibold tracking-[-0.01em]">{readback}</p>
      <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-amber-300">
        <Icon icon={HourglassIcon} size={14} play />
        {held
          ? `No answer from ${sup}. Call them: the bill is on hold.`
          : `With ${sup}${since ? ` · ${clock(sec)}` : ""}. You can keep talking.`}
      </p>
      {demoSec > 0 && !held && (
        <p className="mt-0.5 text-[12px] text-white/50">
          Demo mode: approves itself{since ? ` in ${Math.max(0, demoSec - sec)}s` : ` after ${demoSec}s`}
        </p>
      )}
    </div>
  );
}

type LiveRoom = { level: "normal" | "noisy" | "hold"; reason: RoomReason };

const ROOM_TEXT: Record<RoomReason, string> = {
  quiet: "quiet, fully hands-free",
  machine: "filtering machine noise",
  voices: "other voices around, listening to you only",
  very_loud: "very loud, try Hold to talk",
};

const MIC_MODES: Record<
  MicMode,
  { title: string; short: string; body: string }
> = {
  auto: {
    title: "Auto",
    short: "adjusts by itself",
    body: "Reads the room and adjusts on its own: fully hands-free when it's quiet, filters machine noise, and listens only to you when the TV or other people are talking. Suggests Hold to talk if it gets too loud.",
  },
  normal: {
    title: "Normal",
    short: "everyday sites",
    body: "Hands-free. Ignores steady noise like fans; FieldNote also ignores the TV and people not talking to it.",
  },
  noisy: {
    title: "Noisy place",
    short: "keep the phone close",
    body: "Only lets clearly close speech through. Best with the phone in your shirt pocket or a headset mic. Quiet speech from far away is dropped.",
  },
  hold: {
    title: "Hold to talk",
    short: "drills, crowds, loud TV",
    body: "Like a walkie-talkie: FieldNote hears only while you hold the orb. Nothing else gets in, however loud it is.",
  },
};

/** Choose how the mic picks up speech, with plain tips for loud sites. */
function ListeningSheet({
  open,
  mode,
  info,
  room,
  onChoose,
  onClose,
}: {
  open: boolean;
  mode: MicMode;
  info?: MicInfo;
  room?: LiveRoom;
  onChoose: (m: MicMode) => void;
  onClose: () => void;
}) {
  const filters = info
    ? [
        info.noiseSuppression && "noise filter",
        info.echoCancellation && "echo cancel",
        info.voiceIsolation && "voice isolation",
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  return (
    <Sheet
      dark
      open={open}
      onClose={onClose}
      title="Listening"
      subtitle="How FieldNote picks out your voice. You can change it during a call."
    >
      {(Object.keys(MIC_MODES) as MicMode[]).map((m) => (
        <SheetButton
          key={m}
          dark
          role="menuitemradio"
          aria-checked={mode === m}
          selected={mode === m}
          onClick={() => {
            onChoose(m);
            onClose();
          }}
          icon={
            m === "hold" ? (
              <HandGlyph />
            ) : m === "noisy" ? (
              <NoiseGlyph />
            ) : m === "auto" ? (
              <AutoGlyph />
            ) : (
              <EarGlyph />
            )
          }
          iconClass={mode === m ? "bg-[#8AB4FF]/20 text-[#8AB4FF]" : undefined}
          title={MIC_MODES[m].title}
          sub={
            <span className="whitespace-normal">
              {m === "auto" && room && mode === "auto" && (
                <span className="mb-0.5 block font-semibold text-[#8AB4FF]">
                  Now: {ROOM_TEXT[room.reason]}
                </span>
              )}
              {MIC_MODES[m].body}
            </span>
          }
          trailing={<RadioDot dark on={mode === m} />}
          className="py-2.5"
        />
      ))}
      <div className="mt-1 rounded-2xl bg-white/[0.04] px-3 py-2.5 text-[12px] leading-relaxed text-white/55">
        <p className="font-semibold text-white/75">Tips for loud sites</p>
        <p>
          A headset or earbuds mic near your mouth works best. Noise-cancelling
          earbuds help you hear FieldNote; their mic is what helps it hear you.
        </p>
        {filters && (
          <p className="mt-1 text-white/40">
            This phone: {filters}
            {info?.voiceIsolation ? "" : " · voice isolation not available"}
          </p>
        )}
      </div>
    </Sheet>
  );
}

function EarGlyph() {
  return (
    <svg
      aria-hidden
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 8.5a6 6 0 1 1 12 0c0 3.5-3 4.5-3 7.5a3.5 3.5 0 0 1-6.5 1.8" />
      <path d="M15 8.5a3 3 0 1 0-6 0" />
    </svg>
  );
}

function NoiseGlyph() {
  return (
    <svg
      aria-hidden
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="M3 12h2M7 8v8M11 5v14M15 9v6M19 11v2M21 12h0" />
    </svg>
  );
}

function HandGlyph() {
  return (
    <svg
      aria-hidden
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8" />
      <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
    </svg>
  );
}

function AutoGlyph() {
  return (
    <svg
      aria-hidden
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z" />
      <path d="M19 15l.8 1.9 1.9.8-1.9.8L19 20.4l-.8-1.9-1.9-.8 1.9-.8z" />
    </svg>
  );
}

/** The technician is talking (or just did) and FieldNote hasn't answered yet. */
function ListeningBubble() {
  return (
    <div
      aria-label="Listening"
      className="flex items-center gap-1 self-end rounded-[20px] rounded-br-md bg-signal/40 px-4 py-3.5"
    >
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="h-1.5 w-1.5 rounded-full bg-white/80"
          animate={{ opacity: [0.3, 1, 0.3], y: [0, -2, 0] }}
          transition={{ duration: 1, repeat: Infinity, delay: i * 0.15 }}
        />
      ))}
    </div>
  );
}

function CameraGlyph({ size = 18 }: { size?: number }) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
      <circle cx="12" cy="13" r="3" />
    </svg>
  );
}

/**
 * What FieldNote sees: the live camera, while it helps with the repair. Anything it
 * logs (with the picture) lands on the job and in the supervisor's chat.
 */
function CameraPanel({
  live,
  starting,
  facing,
  logged,
  paused,
  guide,
  onGuide,
  onClose,
  onFlip,
}: {
  live: LiveController;
  starting: boolean;
  facing: "environment" | "user";
  logged: number;
  paused: boolean;
  guide: boolean;
  onGuide: (on: boolean) => void;
  onClose: () => void;
  onFlip: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.srcObject = starting ? null : (live.cameraStream ?? null);
    if (v.srcObject) void v.play().catch(() => undefined);
  }, [live, starting, facing]);
  return (
    <div className="relative z-10 px-4 pb-2">
      <div className="relative overflow-hidden rounded-[24px] border border-white/10 bg-black shadow-[0_18px_40px_-20px_rgba(0,0,0,0.9)]">
        <video
          ref={video}
          muted
          playsInline
          className={cn(
            "block aspect-[4/3] max-h-[36dvh] w-full object-cover",
            facing === "user" && "-scale-x-100",
            paused && "opacity-40",
          )}
        />
        {starting && (
          <p className="absolute inset-0 grid place-items-center text-[13px] text-white/60">
            Opening camera…
          </p>
        )}
        <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">
          <span
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              paused ? "bg-white/50" : "animate-pulse bg-[#E5484D]",
            )}
          />
          {paused
            ? "Paused · nothing is sent"
            : guide
              ? "Watching · guides as you work"
              : "FieldNote can see this"}
        </span>
        <div className="absolute right-2.5 top-2.5 flex gap-2">
          <button
            type="button"
            onClick={onFlip}
            aria-label="Switch camera"
            className="grid h-10 w-10 place-items-center rounded-full bg-black/55 text-white backdrop-blur active:scale-95"
          >
            <Icon icon={RefreshCWIcon} size={17} />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Turn camera off"
            className="grid h-10 w-10 place-items-center rounded-full bg-black/55 text-white backdrop-blur active:scale-95"
          >
            <Icon icon={XIcon} size={18} />
          </button>
        </div>
        <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
          {logged > 0 ? (
            <span className="rounded-full bg-signal/90 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">
              {logged} added to the job · supervisor sees it
            </span>
          ) : (
            <span />
          )}
          {!paused && (
            <button
              type="button"
              role="switch"
              aria-checked={guide}
              onClick={() => onGuide(!guide)}
              className={cn(
                "shrink-0 rounded-full px-3 py-1.5 text-[12px] font-semibold backdrop-blur transition active:scale-95",
                guide ? "bg-white text-[#0B0B10]" : "bg-black/55 text-white",
              )}
            >
              {guide ? "Guiding · tap for quiet" : "Only when I ask"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
