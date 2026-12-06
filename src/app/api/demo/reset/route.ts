import type { NextRequest } from "next/server";
import { checkPin, errorResponse, json } from "@/lib/http";
import { resetDemo } from "@/lib/store";

export async function POST(req: NextRequest) {
  if (!checkPin(req)) return json({ ok: false, error: "PIN required" }, 401);
  try {
    await resetDemo();
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
