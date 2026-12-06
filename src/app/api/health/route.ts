import { getStore } from "@/lib/store";
import { json } from "@/lib/http";

export async function GET() {
  const store = await getStore();
  return json({ ok: true, backend: store.kind, at: new Date().toISOString() });
}
