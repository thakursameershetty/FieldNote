"use client";

import { RoundButton, StatusPill, TopBar } from "@/components/glass";
import { Icon } from "@/components/Icon";
import { ArrowLeftIcon } from "@/components/icons/arrow-left";
import { WrenchIcon } from "@/components/icons/wrench";
import { ToolboxScreen } from "@/components/ToolboxScreen";
import { usePoll } from "@/hooks/usePoll";
import { useTechId } from "@/hooks/useTechId";
import type { ToolboxView } from "@/lib/toolbox";

/** The technician's toolbox: every part, its price, what's left, and what came off. Live. */
export default function MyToolbox() {
  const [techId] = useTechId();
  const { data, stale } = usePoll<ToolboxView>(`/api/toolbox?tech=${encodeURIComponent(techId)}`, 4000, { cacheKey: `toolbox:${techId}` });
  const v = data && "parts" in data ? data : null;
  const others = v?.people.filter((p) => p.id !== techId).map((p) => p.name) ?? [];

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pb-12">
      <TopBar
        left={
          <RoundButton href="/" label="Back to today">
            <Icon icon={ArrowLeftIcon} size={20} />
          </RoundButton>
        }
        center={stale ? <StatusPill tone="offline">Saved copy</StatusPill> : <StatusPill tone="live">Live</StatusPill>}
      />
      <header className="mt-7 mb-5 flex items-center gap-3.5">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-[20px] bg-gradient-to-b from-[#4A82FF] to-signal text-white shadow-[0_12px_28px_-10px_rgba(51,112,247,0.75)]">
          <Icon icon={WrenchIcon} size={24} />
        </span>
        <div className="min-w-0">
          <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.035em]">{v?.toolbox.name ?? "My toolbox"}</h1>
          <p className="truncate text-[14px] text-muted">
            {v ? [v.toolbox.area, others.length ? `Shared with ${others.join(", ")}` : "Your parts"].filter(Boolean).join(" · ") : "Loading…"}
          </p>
        </div>
      </header>
      {v ? <ToolboxScreen v={v} mine /> : <p className="py-16 text-center text-[14px] text-muted">Loading parts…</p>}
    </main>
  );
}
