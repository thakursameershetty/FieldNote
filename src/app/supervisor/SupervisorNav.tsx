"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartLineIcon } from "@/components/icons/chart-line";
import { GaugeIcon } from "@/components/icons/gauge";
import { MessageCircleIcon } from "@/components/icons/message-circle";
import { RotateCCWIcon } from "@/components/icons/rotate-ccw";
import { TruckIcon } from "@/components/icons/truck";
import { UsersIcon } from "@/components/icons/users";
import { WrenchIcon } from "@/components/icons/wrench";
import { SparklesIcon } from "@/components/icons/sparkles";
import { Icon } from "@/components/Icon";
import { usePoll } from "@/hooks/usePoll";
import { SupervisorNotifier } from "@/components/Notifier";
import { SoundsButton } from "@/components/SoundsSwitch";
import type { Approval } from "@/lib/types";
import { cn } from "@/lib/utils";
import { pinHeaders, usePin } from "./pin";
import { LogoMark } from "@/components/Logo";
import { AutoApproveButton } from "./auto-approve";
import { LanguageButton } from "./lang";
import { LocationButton } from "./location";
import { useResetDemo } from "./ui";
import { UsageButton } from "./usage";

const TABS = [
  ["/supervisor", "Approvals", MessageCircleIcon],
  ["/supervisor/jobs", "Jobs", TruckIcon],
  ["/supervisor/team", "Team", UsersIcon],
  ["/supervisor/stock", "Stock", WrenchIcon],
  ["/supervisor/analytics", "Analytics", ChartLineIcon],
  ["/supervisor/tests", "Tests", GaugeIcon],
] as const;

/** The requests waiting on the supervisor: the badge on Approvals, and the ping for new ones. */
function usePending() {
  const pin = usePin();
  const { data } = usePoll<{ pending: Approval[] }>("/api/approvals", 4000, { headers: pinHeaders(pin) });
  return data?.pending;
}

/**
 * Desktop: a left sidebar (brand, sections, technician view and reset at the foot).
 * Phone: a bottom tab bar within thumb reach; each page carries its own header.
 */
export function SupervisorNav() {
  const path = usePathname();
  const pin = usePin();
  const pendingList = usePending();
  const pending = pendingList?.length ?? 0;
  const { reset, resetting } = useResetDemo();

  return (
    <>
      <SupervisorNotifier pending={pendingList} headers={pinHeaders(pin)} />
      <aside className="sticky top-0 hidden h-dvh w-[232px] shrink-0 flex-col border-r border-ink/[0.06] bg-white/80 px-3 py-5 backdrop-blur-xl md:flex lg:w-[256px]">
        <div className="flex items-center gap-2.5 px-2">
          <LogoMark size={26} className="shrink-0 text-signal" />
          <div className="min-w-0 leading-tight">
            <p className="text-[15px] font-semibold tracking-[-0.01em]">FieldNote</p>
            <p className="text-[12px] text-muted">Supervisor</p>
          </div>
        </div>
        {/* Which location you're looking at: everything below follows it. */}
        <div className="mt-4 px-1">
          <LocationButton className="flex min-h-11 w-full items-center gap-2.5 rounded-xl border border-ink/[0.08] bg-white px-3 text-left transition hover:bg-mist">
            {(label) => (
              <>
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-bold text-white" aria-hidden>
                  {label === "All locations" ? "★" : label.slice(0, 1)}
                </span>
                <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{label}</span>
                <span className="text-[11px] font-semibold text-muted" aria-hidden>
                  Change
                </span>
              </>
            )}
          </LocationButton>
        </div>

        <nav aria-label="Supervisor" className="mt-7 flex flex-col gap-1">
          {TABS.map(([href, label, I]) => {
            const on = path === href || (href !== "/supervisor" && path.startsWith(`${href}/`));
            return (
              <Link
                key={href}
                href={href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-xl px-3 text-[14px] font-semibold transition",
                  on ? "bg-pastel text-signal" : "text-ink/70 hover:bg-mist hover:text-ink",
                )}
              >
                <Icon icon={I} size={18} play={on} />
                <span className="flex-1">{label}</span>
                {href === "/supervisor" && pending > 0 && (
                  <span className="grid h-5 min-w-5 place-items-center rounded-full bg-signal px-1.5 text-[11px] font-bold text-white">{pending}</span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto flex flex-col gap-1">
          <LanguageButton className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-[14px] font-medium text-muted transition hover:bg-mist hover:text-ink">
            {(name, short) => (
              <>
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-pastel text-[12px] font-bold text-signal" aria-hidden>
                  {short}
                </span>
                <span>
                  Your language · <span className="font-semibold text-ink">{name}</span>
                </span>
              </>
            )}
          </LanguageButton>
          <SoundsButton />
          <AutoApproveButton />
          <UsageButton />
          <Link
            href="/help#walkie"
            className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-[14px] font-medium text-muted transition hover:bg-mist hover:text-ink"
          >
            <Icon icon={SparklesIcon} size={17} />
            How FieldNote works
          </Link>
          <button
            onClick={reset}
            disabled={resetting}
            className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-[14px] font-medium text-muted transition hover:bg-mist hover:text-ink disabled:opacity-50"
          >
            <Icon icon={RotateCCWIcon} size={17} play={resetting} />
            {resetting ? "Resetting…" : "Reset demo"}
          </button>
          <Link
            href="/"
            className="mt-1 flex min-h-11 items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#4A82FF] to-signal px-3 text-[14px] font-semibold text-white shadow-[0_8px_18px_-8px_rgba(51,112,247,0.8)]"
          >
            Technician view
          </Link>
        </div>
      </aside>

      {/* Phone tab bar */}
      <nav
        aria-label="Supervisor"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-ink/[0.06] bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5">
          {/* Five fit under a thumb: Tests stays on desktop. */}
          {TABS.filter(([href]) => href !== "/supervisor/tests").map(([href, label, I]) => {
            const on = path === href || (href !== "/supervisor" && path.startsWith(`${href}/`));
            return (
              <Link
                key={href}
                href={href}
                aria-current={on ? "page" : undefined}
                className={cn("flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition", on ? "text-signal" : "text-muted")}
              >
                <span className={cn("relative grid h-8 w-12 place-items-center rounded-full transition-colors", on ? "bg-pastel" : "")}>
                  <Icon icon={I} size={19} play={on} />
                  {href === "/supervisor" && pending > 0 && (
                    <span className="absolute -top-0.5 right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-white bg-signal px-1 text-[10px] font-bold text-white">
                      {pending}
                    </span>
                  )}
                </span>
                {label}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
