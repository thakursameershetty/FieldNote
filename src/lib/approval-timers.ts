import { decideApproval, loadSettings } from "./closeout";
import { getStore, type DataStore } from "./store";
import type { Approval } from "./types";
import { nowIso } from "./util";

/** Requests that still leave a valid bill when refused: no answer means the normal price. */
const FALLS_BACK = new Set<Approval["type"]>(["discount", "warranty"]);

/**
 * Settle requests nobody answered. Called from the routes the phones and the supervisor
 * screen already poll, so no background timer is needed and a supervisor out of coverage
 * never leaves a technician stuck at the door.
 *  - Demo auto-approve on: approve once the request is demoAutoApproveSec old.
 *  - Otherwise, after timeoutSec: a discount or warranty claim falls back to the normal
 *    price; anything else (over the limit, stock-out, a check) stays on hold.
 * decideApproval only acts on pending requests, so concurrent polls are safe.
 */
export async function settleOverdueApprovals(store?: DataStore, list?: Approval[]) {
  const s = store ?? (await getStore());
  const pending = (list ?? (await s.list<Approval>("approvals"))).filter((a) => a.status === "pending" && !a.afterCommit);
  if (!pending.length) return 0;
  const { approvals: cfg } = await loadSettings(s);
  const now = Date.now();
  let changed = 0;
  for (const a of pending) {
    const age = (now - Date.parse(a.createdAt)) / 1000;
    if (cfg.demoAutoApproveSec > 0 && age >= cfg.demoAutoApproveSec) {
      const r = await decideApproval(a.id, "approved", "Auto-approved (demo)", "demo");
      if (r.changed) changed++;
    } else if (age >= cfg.timeoutSec) {
      if (FALLS_BACK.has(a.type)) {
        const r = await decideApproval(a.id, "rejected", "No answer · normal price", "timeout");
        if (r.changed) changed++;
      } else if (!a.heldAt) {
        await s.update("approvals", a.id, { heldAt: nowIso() });
        changed++;
      }
    }
  }
  return changed;
}
