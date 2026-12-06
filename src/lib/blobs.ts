import { AwsClient } from "aws4fetch";
import { getStore } from "@/lib/store";
import { logLine } from "@/lib/util";

/**
 * Photos, videos, camera frames and voice recordings. With R2 configured (R2_ACCOUNT_ID,
 * R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET) they are kept in Cloudflare R2, so
 * they outlive restarts and deploys; without it they stay in the data store as before.
 * Reads fall back to the data store, so anything saved before R2 was switched on still loads.
 */
export type BlobKind = "messageMedia" | "messageAudio" | "snapshots";
export interface Blob {
  data: Buffer;
  mime: string;
}

let client: { aws: AwsClient; base: string } | null | undefined;
function r2() {
  if (client !== undefined) return client;
  const { R2_ACCOUNT_ID: acct, R2_ACCESS_KEY_ID: id, R2_SECRET_ACCESS_KEY: secret, R2_BUCKET: bucket } = process.env;
  client =
    acct && id && secret && bucket
      ? { aws: new AwsClient({ accessKeyId: id, secretAccessKey: secret, service: "s3", region: "auto" }), base: `https://${acct}.r2.cloudflarestorage.com/${bucket}` }
      : null;
  return client;
}

/** True when files go to Cloudflare R2. */
export const hasR2 = () => !!r2();

const url = (base: string, kind: BlobKind, key: string) => `${base}/${kind}/${encodeURIComponent(key)}`;

export async function putBlob(kind: BlobKind, key: string, blob: Blob, extra: Record<string, unknown> = {}) {
  const c = r2();
  if (c) {
    try {
      // Sign, then send the bytes ourselves: a signed Request's body goes out as a stream with
      // no length on some Node versions, and R2 refuses that (411).
      const body = new Uint8Array(blob.data);
      const signed = await c.aws.sign(url(c.base, kind, key), { method: "PUT", body, headers: { "content-type": blob.mime } });
      const headers = new Headers(signed.headers);
      headers.set("content-length", String(body.byteLength));
      const res = await fetch(signed.url, { method: "PUT", headers, body });
      if (res.ok) return;
      logLine("r2_put_failed", { kind, key, status: res.status });
    } catch (e) {
      logLine("r2_put_failed", { kind, key, error: String(e) });
    }
  }
  // No R2, or it failed: keep it in the data store so nothing is lost.
  const store = await getStore();
  await store.set(kind, key, { ...extra, data: blob.data.toString("base64"), mime: blob.mime });
}

export async function getBlob(kind: BlobKind, key: string): Promise<Blob | null> {
  const c = r2();
  if (c) {
    try {
      const res = await c.aws.fetch(url(c.base, kind, key));
      if (res.ok) return { data: Buffer.from(await res.arrayBuffer()), mime: res.headers.get("content-type") ?? "application/octet-stream" };
      if (res.status !== 404) logLine("r2_get_failed", { kind, key, status: res.status });
    } catch (e) {
      logLine("r2_get_failed", { kind, key, error: String(e) });
    }
  }
  const store = await getStore();
  const d = await store.get<{ data: string; mime: string }>(kind, key);
  return d ? { data: Buffer.from(d.data, "base64"), mime: d.mime } : null;
}
