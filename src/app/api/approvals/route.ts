import type { NextRequest } from "next/server";
import { checkPin, errorResponse, json } from "@/lib/http";
import { getStore } from "@/lib/store";
import type { Approval } from "@/lib/types";
import { summariseApproval } from "@/lib/approval-summary";
import { settleOverdueApprovals } from "@/lib/approval-timers";

/** Supervisor list: pending first (oldest first), then today's decisions. */
export async function GET(req: NextRequest) {
  if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
  try {
    const store = await getStore();
    let all = await store.list<Approval>("approvals");
    if (await settleOverdueApprovals(store, all)) all = await store.list<Approval>("approvals");
    const pending = all.filter((a) => a.status === "pending").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const decided = all
      .filter((a) => a.status !== "pending")
      .sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""))
      .slice(0, 20);
    for (const a of pending) {
      // Requests made before summaries existed: brief them once.
      if (!a.summary && !a.afterCommit && a.type !== "stock_out") void summariseApproval(a.id);
    }
    return json({ pending, decided });
  } catch (e) {
    return errorResponse(e);
  }
}
