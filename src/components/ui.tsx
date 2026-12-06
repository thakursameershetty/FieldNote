import Link from "next/link";
import { ArrowLeftIcon } from "@/components/icons/arrow-left";
import { Icon } from "@/components/Icon";
import type { JobStatus } from "@/lib/types";

export function Card({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return <div className={`glass rounded-[28px] ${className}`}>{children}</div>;
}

const statusStyle: Record<JobStatus, { label: string; cls: string }> = {
  assigned: { label: "Assigned", cls: "bg-pastel text-signal" },
  in_progress: { label: "In progress", cls: "bg-pastel-2 text-signal" },
  awaiting_approval: { label: "Awaiting approval", cls: "bg-offline-bg text-offline" },
  ready_to_close: { label: "Ready to close", cls: "bg-done-bg text-done" },
  closed: { label: "Closed", cls: "bg-done-bg text-done" },
};

export function StatusChip({ status }: { status: JobStatus }) {
  const s = statusStyle[status];
  return <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ${s.cls}`}>{s.label}</span>;
}

export function Chip({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <span className={`glass-strong inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-signal ${className}`}>{children}</span>;
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-signal">
      <Icon icon={ArrowLeftIcon} size={18} /> {children}
    </Link>
  );
}

export function Button({
  children,
  onClick,
  variant = "primary",
  className = "",
  disabled,
  type = "button",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "done" | "danger" | "ghost";
  className?: string;
  disabled?: boolean;
  type?: "button" | "submit";
}) {
  const v = {
    primary: "bg-gradient-to-b from-[#4A82FF] to-signal text-white shadow-[0_12px_28px_-10px_rgba(51,112,247,0.7),inset_0_1px_0_rgba(255,255,255,0.35)]",
    secondary: "glass-strong text-ink",
    done: "bg-gradient-to-b from-[#2DBA6F] to-done text-white shadow-[0_12px_28px_-10px_rgba(33,168,97,0.6),inset_0_1px_0_rgba(255,255,255,0.3)]",
    danger: "glass-strong text-danger",
    ghost: "bg-transparent text-signal",
  }[variant];
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex min-h-14 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold transition active:scale-[0.98] disabled:opacity-50 ${v} ${className}`}
    >
      {children}
    </button>
  );
}
