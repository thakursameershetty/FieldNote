import type { NextRequest } from "next/server";
import { commitCloseOut, proposeCloseOut, requestApproval, sendInvoice, ToolError } from "@/lib/closeout";
import { baseUrl, errorResponse, json } from "@/lib/http";
import { askSupervisor } from "@/lib/ask-supervisor";
import { logFinding } from "@/lib/findings";
import { AskSupervisor, CommitCloseOut, LogFinding, ProposeCloseOut, RequestApproval, SendInvoice } from "@/lib/schemas";
import { logLine } from "@/lib/util";
import { isHelp } from "@/lib/jobs-list";
import { getStore } from "@/lib/store";
import type { Job } from "@/lib/types";

const BILLING = new Set(["propose_close_out", "commit_close_out", "request_approval", "send_invoice"]);

/** One endpoint per Live tool. The phone forwards each toolCall here. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/jobs/[id]/tools/[name]">) {
  const { id, name } = await ctx.params;
  const started = Date.now();
  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
    if (BILLING.has(name)) {
      const job = await (await getStore()).get<Job>("jobs", id);
      if (job && isHelp(job)) throw new ToolError("This is a help session, not a job: there is nothing to bill. If they want to bill it, the supervisor adds it as a job.");
    }
    let result: unknown;
    switch (name) {
      case "propose_close_out": {
        const args = ProposeCloseOut.parse({ ...body, job_id: id });
        result = await proposeCloseOut(args, body.source === "offline_note" ? "offline_note" : "live");
        break;
      }
      case "commit_close_out":
        result = await commitCloseOut(id, CommitCloseOut.parse(body));
        break;
      case "request_approval":
        result = await requestApproval(id, RequestApproval.parse(body));
        break;
      case "log_finding":
        result = await logFinding(id, LogFinding.parse(body));
        break;
      case "ask_supervisor":
        result = await askSupervisor(id, AskSupervisor.parse(body));
        break;
      case "send_invoice":
        result = await sendInvoice(id, SendInvoice.parse(body), baseUrl(req));
        break;
      default:
        throw new ToolError(`Unknown tool ${name}`);
    }
    logLine("tool_call", { jobId: id, tool: name, ok: true, latencyMs: Date.now() - started });
    return json(result);
  } catch (e) {
    logLine("tool_call", { jobId: id, tool: name, ok: false, latencyMs: Date.now() - started, error: String(e) });
    return errorResponse(e);
  }
}
