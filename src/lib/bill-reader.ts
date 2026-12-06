import { ThinkingLevel } from "@google/genai";
import { ToolError } from "./closeout";
import { generateWithFallback } from "./gemini";
import { fastModel, noteModel } from "./live-config";
import { getStore } from "./store";
import type { ApplianceType, CatalogueItem, Toolbox } from "./types";
import { logLine } from "./util";

export interface BillLine {
  /** As written or said on the bill. */
  said: string;
  qty: number;
  /** Cost to us, each (from the bill). 0 when not given. */
  costInr: number;
  /** Matched catalogue part, or "" for a new part. */
  sku: string;
  /** For a new part: a clean name, what technicians call it, what it's for, and a selling price. */
  name: string;
  short: string;
  appliance: ApplianceType;
  priceInr: number;
}

export interface BillDraft {
  supplier: string;
  billNo: string;
  date: string;
  transcript: string;
  lines: BillLine[];
  /** Where the supervisor said it should go, if they did: a store room / toolbox id, or a new toolbox. */
  destination: { kind: "place"; id: string } | { kind: "new_toolbox" } | null;
}

const SCHEMA = {
  type: "object",
  properties: {
    supplier: { type: "string" },
    billNo: { type: "string" },
    date: { type: "string" },
    transcript: { type: "string" },
    destination: { type: "string" },
    lines: {
      type: "array",
      items: {
        type: "object",
        properties: {
          said: { type: "string" },
          qty: { type: "number" },
          unitCostInr: { type: "number" },
          sku: { type: "string" },
          name: { type: "string" },
          short: { type: "string" },
          appliance: { type: "string", enum: ["ac", "refrigerator", "washing_machine"] },
        },
        required: ["said", "qty", "unitCostInr", "sku", "name", "short", "appliance"],
      },
    },
  },
  required: ["supplier", "billNo", "date", "transcript", "destination", "lines"],
};

const STOP = new Set(["for", "the", "and", "with", "unit", "part", "spare", "new", "per", "job", "can", "pcs", "nos"]);
const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z\u0900-\u0dff]+/).filter((w) => w.length >= 3 && !STOP.has(w)));
/** Ratings and sizes: "35+5 MFD" → 35, 5; "2.5 µF" → 2.5; "190L" → 190. */
const numbers = (s: string) => new Set((s.match(/\d+(?:\.\d+)?/g) ?? []).map((n) => String(Number(n))));

/**
 * Is this bill line really that part? The names must share a whole word ("gasket" is not
 * "gas"), and when both give a rating or size, at least one must agree (a 2.5 µF capacitor
 * is not a 35/5 one). Guards against loose matches from the model.
 */
function samePart(line: string, c: CatalogueItem) {
  const theirs = words(line);
  const ours = words([c.name, c.short, ...c.aliases].join(" "));
  if (![...theirs].some((w) => ours.has(w) || ours.has(w.replace(/s$/, "")))) return false;
  const a = numbers(line);
  const b = numbers([c.name, c.short].join(" "));
  return !a.size || !b.size || [...a].some((n) => b.has(n));
}

/** Exact name or alias match, for when the model didn't give a sku. */
const byName = (line: string, catalogue: CatalogueItem[]) => {
  const t = line.trim().toLowerCase();
  return catalogue.find((c) => [c.name, c.short, ...c.aliases].some((n) => n.toLowerCase() === t));
};

/** Selling price for a new part when we only know its cost: about 30% on top, to the nearest ₹10. */
const markUp = (cost: number) => (cost > 0 ? Math.max(10, Math.round((cost * 1.3) / 10) * 10) : 0);

/**
 * Read supplier bills (photos or PDFs), a spoken list, or typed text into stock lines.
 * Each line is matched to a part we already stock, or proposed as a new one. Nothing is
 * stored here: the supervisor checks the draft first.
 */
export async function readBill(input: { files: { mime: string; data: Buffer }[]; audio?: { mime: string; data: Buffer }; text?: string }): Promise<BillDraft> {
  if (!input.files.length && !input.audio && !input.text?.trim()) throw new ToolError("Add a bill photo, say what came in, or type it");
  const store = await getStore();
  const [catalogue, places] = await Promise.all([store.list<CatalogueItem>("catalogue"), store.list<Toolbox>("toolboxes")]);
  const parts = catalogue.map((c) => `${c.sku}: ${c.name} (also "${[c.short, ...c.aliases].join('", "')}"; for ${c.applianceTypes.join("/")})`).join("\n");
  const where = places.map((p) => `${p.id}: ${p.name}`).join("\n");

  const res = await generateWithFallback(
    [noteModel(), fastModel()],
    {
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `A home-appliance repair business in India is taking in stock. Below is what came in: supplier bill photos or PDFs, and/or the supervisor saying or typing it (any Indian language, English or a mix).
Read every item line. Ignore taxes, totals, discounts, transport and anything that is not a part.

Parts we already stock (sku: name):
${parts}

Places stock can go (id: name):
${where}

Return JSON:
- supplier, billNo, date (YYYY-MM-DD): from the bill, or "" if not there. Never invent. Indian bills write dates day first: 05/12/2026 is 5 December 2026.
- transcript: what the supervisor said or typed, word for word in its own script; "" if nothing was said.
- destination: an id from the places list if the supervisor said where it goes (e.g. "store room lo pettu", "Ravi toolbox ki", "Toolbox 3"), "new" if they asked for a new toolbox, else "".
- lines: one per item. qty as a number (default 1). unitCostInr: price per unit before tax if shown, else line amount / qty, else 0.
  sku: the matching sku from our list when it is clearly the same part (same kind and rating; "condenser"/"capacitor" and Hindi/Telugu names count), else "".
  name: for a new part, a clean shop name (e.g. "AC fan capacitor 2.5 µF"); for a match, our name. short: two or three words a technician would say. appliance: what it is for.`,
            },
            ...input.files.map((f) => ({ inlineData: { mimeType: f.mime, data: f.data.toString("base64") } })),
            ...(input.audio ? [{ inlineData: { mimeType: input.audio.mime, data: input.audio.data.toString("base64") } }] : []),
            ...(input.text?.trim() ? [{ text: `Typed by the supervisor:\n${input.text.trim()}` }] : []),
          ],
        },
      ],
      config: { responseMimeType: "application/json", responseJsonSchema: SCHEMA, temperature: 0, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
    },
    45_000,
  );
  const raw = JSON.parse(res.text ?? "{}") as {
    supplier?: string;
    billNo?: string;
    date?: string;
    transcript?: string;
    destination?: string;
    lines?: { said?: string; qty?: number; unitCostInr?: number; sku?: string; name?: string; short?: string; appliance?: string }[];
  };

  const bySku = new Map(catalogue.map((c) => [c.sku, c]));
  const lines: BillLine[] = (raw.lines ?? []).slice(0, 60).map((l) => {
    const qty = Math.max(1, Math.round(Number(l.qty) || 1));
    const costInr = Math.max(0, Math.round(Number(l.unitCostInr) || 0));
    const appliance = (["ac", "refrigerator", "washing_machine"].includes(l.appliance ?? "") ? l.appliance : "ac") as ApplianceType;
    // Trust the model's match only if it's a real sku and really the same part; else an exact name.
    const text = l.said || l.name || "";
    let item = l.sku ? bySku.get(l.sku) : undefined;
    if (item && !samePart(text, item)) item = undefined;
    item ??= byName(l.said ?? "", catalogue) ?? byName(l.short ?? "", catalogue);
    return item
      ? { said: l.said ?? "", qty, costInr, sku: item.sku, name: item.name, short: item.short, appliance: item.applianceTypes[0] ?? appliance, priceInr: item.unitPriceInr }
      : {
          said: l.said ?? "",
          qty,
          costInr,
          sku: "",
          name: (l.name || l.said || "New part").trim().slice(0, 60),
          short: (l.short || l.name || l.said || "part").trim().toLowerCase().slice(0, 30),
          appliance,
          priceInr: markUp(costInr),
        };
  });

  const dest = (raw.destination ?? "").trim();
  logLine("bill_read", { model: res.modelUsed, lines: lines.length, files: input.files.length, audio: !!input.audio });
  return {
    supplier: (raw.supplier ?? "").trim(),
    billNo: (raw.billNo ?? "").trim(),
    date: (raw.date ?? "").trim(),
    transcript: (raw.transcript ?? "").trim(),
    lines,
    destination: dest === "new" ? { kind: "new_toolbox" } : places.some((p) => p.id === dest) ? { kind: "place", id: dest } : null,
  };
}
