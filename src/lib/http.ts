import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { ToolError } from "./closeout";
import { UsageLimitError, waitText } from "./usage";

export const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "cache-control": "no-store" } });

/** Turn any thrown error into a JSON body the agent (or the UI) can act on. */
export function errorResponse(e: unknown) {
  if (e instanceof ZodError) {
    return json(
      {
        ok: false,
        error: "Invalid arguments: " + e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
        say_next: "Fix the arguments and call the tool again, or ask the technician one short question.",
      },
      400,
    );
  }
  if (e instanceof UsageLimitError) {
    const s = Math.ceil(e.retryAfterMs / 1000);
    return NextResponse.json(
      { ok: false, error: e.message, limit: true, retry_after_s: s, say_next: `Tell the technician FieldNote is at its usage limit and to try again in ${waitText(e.retryAfterMs)}.` },
      { status: 429, headers: { "cache-control": "no-store", "retry-after": String(s) } },
    );
  }
  if (e instanceof ToolError) {
    return json({ ok: false, error: e.message, say_next: e.sayNext ?? "Tell the technician in one short sentence what went wrong.", ...e.extra }, 409);
  }
  console.error(e);
  return json({ ok: false, error: e instanceof Error ? e.message : String(e), say_next: "Say something went wrong and to try again." }, 500);
}

export function baseUrl(req: NextRequest) {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return host ? `${proto}://${host}` : req.nextUrl.origin;
}

export function supervisorPin() {
  return process.env.SUPERVISOR_PIN || "2041";
}

export function checkPin(req: NextRequest) {
  return req.headers.get("x-supervisor-pin") === supervisorPin();
}
