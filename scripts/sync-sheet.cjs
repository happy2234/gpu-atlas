#!/usr/bin/env node
/* Pull price rows from a published Google Sheet (CSV link in PRICES_SHEET_CSV_URL) into data/india-prices.csv.
 * The CSV stays the master copy: sheet rows are added, and a row with the same date + card + shop + condition is updated.
 * Exit code 0 with "No changes" when there is nothing new. */
const fs = require("fs"), path = require("path");
const URL_ = process.env.PRICES_SHEET_CSV_URL;
const FILE = path.join(__dirname, "..", "data", "india-prices.csv");
const COLS = ["date", "card", "shop", "price", "url", "stock", "condition", "note"];
function parseCsv(text) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); f = ""; if (row.some((x) => x.trim() !== "")) rows.push(row); row = []; }
    else f += c; }
  row.push(f); if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}
const toObjs = (text) => { const [head, ...body] = parseCsv(text.replace(/^\uFEFF/, "")); if (!head) return [];
  const idx = head.map((h) => h.trim().toLowerCase());
  for (const k of ["date", "card", "shop", "price"]) if (!idx.includes(k)) throw new Error(`Missing column "${k}" (need: ${COLS.join(",")})`);
  return body.map((r) => Object.fromEntries(COLS.map((k) => [k, idx.includes(k) ? String(r[idx.indexOf(k)] ?? "").trim() : ""]))); };
const cell = (v) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const key = (o) => [o.date, o.card.toLowerCase(), o.shop.toLowerCase(), (o.condition || "new").toLowerCase()].join("|");
(async () => {
  if (!URL_) { console.log("PRICES_SHEET_CSV_URL is not set; nothing to sync."); return; }
  const res = await fetch(URL_, { redirect: "follow" });
  if (!res.ok) throw new Error(`Sheet download failed: HTTP ${res.status}`);
  const sheet = toObjs(await res.text()).filter((o) => o.date && o.card && o.shop && o.price);
  const current = fs.existsSync(FILE) ? toObjs(fs.readFileSync(FILE, "utf8")) : [];
  const map = new Map(current.map((o) => [key(o), o])); let added = 0, updated = 0;
  for (const o of sheet) { const k = key(o), old = map.get(k);
    if (!old) { map.set(k, o); added++; } else if (COLS.some((c) => old[c] !== o[c])) { map.set(k, o); updated++; } }
  if (!added && !updated) { console.log(`No changes (${sheet.length} sheet rows, ${current.length} CSV rows).`); return; }
  const rows = [...map.values()].sort((a, b) => a.date.localeCompare(b.date) || a.card.localeCompare(b.card) || Number(a.price) - Number(b.price));
  fs.writeFileSync(FILE, [COLS.join(","), ...rows.map((o) => COLS.map((c) => cell(o[c] || "")).join(","))].join("\n") + "\n");
  console.log(`Synced: ${added} added, ${updated} updated, ${rows.length} rows in data/india-prices.csv.`);
})().catch((e) => { console.error(e.message); process.exit(1); });
