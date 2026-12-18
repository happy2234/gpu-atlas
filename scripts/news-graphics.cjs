#!/usr/bin/env node
/* Original graphics for GPU news posts (content/news/img/*.svg).
 * Every graphic is drawn here from figures stated in the post's sources, and names its data source inside the image.
 * Run: node scripts/news-graphics.cjs   (re-run after changing any figure below) */
const fs = require("fs"), path = require("path");
const OUT = path.join(__dirname, "..", "content", "news", "img");
fs.mkdirSync(OUT, { recursive: true });
const C = { bg: "#f4f5ff", ink: "#17164a", ink2: "#3b3a6e", muted: "#5d5c8a", accent: "#5b3df5", soft: "#ece8ff", mint: "#0b7a59", mintBar: "#12b886", amber: "#c2560c", line: "#dcddf3", white: "#ffffff" };
const F = "Inter, 'Segoe UI', Arial, Helvetica, sans-serif";
const x = (s) => String(s).replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]));
const t = (X, Y, s, o = {}) => `<text x="${X}" y="${Y}" font-family="${F}" font-size="${o.size || 22}" font-weight="${o.w || 400}" fill="${o.fill || C.ink}"${o.anchor ? ` text-anchor="${o.anchor}"` : ""}${o.ls ? ` letter-spacing="${o.ls}"` : ""}>${x(s)}</text>`;
const foil = `<linearGradient id="foil" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7cf5ff"/><stop offset=".3" stop-color="#b79cff"/><stop offset=".55" stop-color="#ff9edb"/><stop offset=".8" stop-color="#ffe27a"/><stop offset="1" stop-color="#8ef0c4"/></linearGradient>`;
const frame = (W, H, inner, credit) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${foil}</defs>
<rect width="${W}" height="${H}" fill="${C.bg}"/><rect x="14" y="14" width="${W - 28}" height="${H - 28}" rx="34" fill="${C.white}" stroke="url(#foil)" stroke-width="6"/>
${inner}
${t(54, H - 44, "GPU Atlas", { size: 20, w: 700, fill: C.accent })}${t(W - 54, H - 44, credit, { size: 17, fill: C.muted, anchor: "end" })}</svg>\n`;
const chip = (X, Y, s) => { const w = s.length * 10.5 + 32; return `<rect x="${X}" y="${Y - 26}" width="${w}" height="38" rx="19" fill="url(#foil)"/>${t(X + 16, Y, s, { size: 19, w: 700 })}`; };
const write = (name, svg) => { fs.writeFileSync(path.join(OUT, name), svg); console.log("wrote", name); };

// Hero cards, 1200 x 630 (also used as the social preview image)
function hero(name, { kicker, big, line1, line2, stats, credit }) {
  const st = (stats || []).map((s, i) => { const X = 54 + i * 370; return `<rect x="${X}" y="420" width="350" height="112" rx="22" fill="${C.soft}"/>${t(X + 22, 468, s[0], { size: 34, w: 800 })}${t(X + 22, 504, s[1], { size: 17, fill: C.ink2 })}`; }).join("");
  write(name, frame(1200, 630, `${chip(54, 92, kicker)}${t(54, 224, big, { size: 104, w: 800, ls: -3 })}${t(56, 284, line1, { size: 30, w: 600, fill: C.ink })}${line2 ? t(56, 326, line2, { size: 24, fill: C.ink2 }) : ""}${st}`, credit));
}

// Grouped horizontal bars: rows of [label, a, b]
function pairBars(name, { title, sub, rows, la, lb, fmt, credit }) {
  const W = 1200, top = 170, rowH = 92, H = top + rows.length * rowH + 110, max = Math.max(...rows.flatMap((r) => [r[1], r[2]])), x0 = 300, x1 = W - 280, sc = (v) => ((x1 - x0) * v) / max;
  const body = rows.map((r, i) => { const y = top + i * rowH;
    return `${t(54, y + 34, r[0], { size: 22, w: 700 })}<rect x="${x0}" y="${y + 8}" width="${sc(r[1])}" height="26" rx="13" fill="${C.line}"/>${t(x0 + sc(r[1]) + 12, y + 29, fmt(r[1]), { size: 19, fill: C.ink2 })}
<rect x="${x0}" y="${y + 42}" width="${sc(r[2])}" height="26" rx="13" fill="${C.accent}"/>${t(x0 + sc(r[2]) + 12, y + 63, `${fmt(r[2])}  (+${Math.round((r[2] / r[1] - 1) * 100)}%)`, { size: 19, w: 700 })}`; }).join("");
  const legend = `<rect x="54" y="${top - 46}" width="22" height="14" rx="7" fill="${C.line}"/>${t(84, top - 34, la, { size: 18, fill: C.ink2 })}<rect x="${84 + la.length * 9.6 + 24}" y="${top - 46}" width="22" height="14" rx="7" fill="${C.accent}"/>${t(84 + la.length * 9.6 + 54, top - 34, lb, { size: 18, fill: C.ink2 })}`;
  write(name, frame(W, H, `${t(54, 80, title, { size: 32, w: 800 })}${t(54, 114, sub, { size: 19, fill: C.ink2 })}${legend}${body}`, credit));
}

// Single horizontal bars: rows of [label, value, note]
function ladder(name, { title, sub, rows, fmt, credit }) {
  const W = 1200, top = 150, rowH = 44, H = top + rows.length * rowH + 100, max = Math.max(...rows.map((r) => r[1])), x0 = 470, x1 = W - 190, sc = (v) => ((x1 - x0) * v) / max;
  const body = rows.map((r, i) => { const y = top + i * rowH;
    return `${t(54, y + 24, r[0], { size: 18, w: 600 })}<rect x="${x0}" y="${y + 8}" width="${sc(r[1])}" height="22" rx="11" fill="${r[3] ? C.mintBar : C.accent}" opacity="${r[3] ? 1 : .85}"/>${t(x0 + sc(r[1]) + 10, y + 25, fmt(r[1]) + (r[2] ? ` ${r[2]}` : ""), { size: 17, w: 700 })}`; }).join("");
  write(name, frame(W, H, `${t(54, 78, title, { size: 30, w: 800 })}${t(54, 110, sub, { size: 18, fill: C.ink2 })}${body}`, credit));
}

// Timeline: events of [date, text, highlight]
function timeline(name, { title, sub, events, credit }) {
  const W = 1200, top = 160, rowH = 62, H = top + events.length * rowH + 90;
  const body = events.map((e, i) => { const y = top + i * rowH;
    return `<circle cx="80" cy="${y + 14}" r="${e[2] ? 11 : 8}" fill="${e[2] ? C.accent : C.white}" stroke="${C.accent}" stroke-width="4"/>${t(112, y + 21, e[0], { size: 20, w: 700, fill: e[2] ? C.accent : C.ink })}${t(300, y + 21, e[1], { size: 20, fill: C.ink2 })}`; }).join("");
  write(name, frame(W, H, `${t(54, 78, title, { size: 30, w: 800 })}${t(54, 110, sub, { size: 18, fill: C.ink2 })}<line x1="80" y1="${top + 14}" x2="80" y2="${top + (events.length - 1) * rowH + 14}" stroke="${C.line}" stroke-width="4"/>${body}`, credit));
}

const usd = (v) => `$${v.toLocaleString("en-US")}`;
const inr = (v) => `₹${v.toLocaleString("en-IN")}`;

// ---- Story: India seeks steady GPU supply from the US (Dec 2026) ----
hero("india-us-gpu-supply-hero.svg", { kicker: "India–US interim trade deal", big: "$200 billion", line1: "Data-centre investment India could attract in 6–7 years", line2: "Piyush Goyal, Commerce and Industry Minister, 15 Dec 2026", stats: [["38,000+", "GPUs on the IndiaAI compute portal"], ["12 projects", "India Semiconductor Mission"], ["₹1.64 lakh cr", "Investment in those 12 projects"]], credit: "Data: ANI/Asianet, Digital India, PIB" });
timeline("india-us-trade-timeline.svg", { title: "How the India–US trade deal got here", sub: "Key steps in the talks, as reported by Al Jazeera", events: [
  ["13 Feb 2025", "Modi–Trump meeting launches the bilateral trade talks"],
  ["2 Apr 2025", "US sets a 26% reciprocal tariff on Indian goods"],
  ["6 Aug 2025", "Extra 25% penalty takes the US tariff to 50%"],
  ["2 Feb 2026", "US cuts the rate to 18% after a Modi–Trump call"],
  ["6 Feb 2026", "Joint statement on an interim framework, including GPUs and data-centre goods"],
  ["20 Feb 2026", "US Supreme Court strikes down the emergency tariffs"],
  ["14 Dec 2026", "Interim deal concluded; US tariff on Indian goods capped at 17%", true],
  ["15 Dec 2026", "Goyal: India wants a steady supply of GPUs, chips and semiconductors", true]], credit: "Data: Al Jazeera, Business Standard, ANI/Asianet" });

// ---- Story: memory shortage and GPU prices (Dec 2026) ----
hero("memory-shortage-hero.svg", { kicker: "Memory shortage, 2027 outlook", big: "2–2.5×", line1: "Where many graphics cards could be priced vs launch", line2: "At the forecast peak of the memory shortage (TechSpot / Hardware Unboxed estimate)", stats: [["~6×", "DRAM contract prices since Q4 2025"], ["+10–15%", "DRAM contract prices, Q4 2026 vs Q3"], ["~50%", "Avg. GPU price above launch"]], credit: "Data: TechSpot, TrendForce" });
pairBars("memory-shortage-us-prices.svg", { title: "US graphics card prices: launch vs today", sub: "Launch price (MSRP) and approximate US street price, December 2026", la: "Launch price", lb: "Street price now", fmt: usd, rows: [["RTX 5060 Ti 16 GB", 429, 800], ["RTX 5070", 549, 900], ["RX 9070 XT", 599, 1000], ["RTX 5080", 999, 2200]], credit: "Data: TechSpot, 14 Dec 2026" });
pairBars("memory-shortage-india-prices.svg", { title: "India: launch price vs lowest price this week", sub: "Lowest in-stock new-card price in India, 12–13 Dec 2026, against the launch price in India", la: "Launch price in India", lb: "Lowest price now", fmt: inr, rows: [["RTX 5060", 33000, 55900], ["RX 9060 XT 16 GB", 38100, 56319], ["RTX 5070", 59000, 102909], ["RX 9070 XT", 65400, 107500], ["RTX 5080", 107000, 233809]], credit: "Data: GPU Atlas India price tracker" });

// ---- Story: NVIDIA RTX Spark launches in India (Nov 2026) ----
hero("rtx-spark-india-hero.svg", { kicker: "NVIDIA RTX Spark in India", big: "₹2,99,399", line1: "Starting price of RTX Spark laptops in India", line2: "Lenovo Yoga Pro 9n, 18-core N1X, 32 GB", stats: [["128 GB", "Most unified memory offered"], ["1 petaflop", "FP4 AI performance, 20-core N1X"], ["15 models", "Laptops and mini PCs listed"]], credit: "Data: Digit (24 Nov 2026), NVIDIA" });
ladder("rtx-spark-india-prices.svg", { title: "RTX Spark PCs in India, by price", sub: "Launch prices in India. Green bars are mini PCs; * plus GST", fmt: inr, rows: [
  ["Lenovo Yoga Pro 9n (18-core, 32 GB)", 299399], ["ASUS ProArt P14 (18-core, 24 GB)", 319990], ["ASUS ProArt P14 (18-core, 32 GB)", 329990], ["Lenovo Yoga 9n 2-in-1 (18-core, 32 GB)", 332801],
  ["MSI EdgeMesa N AI+ (20-core, 64 GB)", 389999, "*", true], ["Dell XPS 16 Creator (18-core, 32 GB)", 449990], ["ASUS ProArt P16 (20-core, 64 GB)", 489990], ["MSI Prestige N16 Flip AI+ (64 GB)", 499990, "(Q1 2027)"],
  ["HP OmniBook Ultra 16 (20-core, 64 GB)", 549999], ["ASUS ProArt P16 (20-core, 128 GB)", 649990], ["Lenovo Yoga Pro 9n (20-core, 128 GB)", 699990], ["HP OmniBook Ultra 16 (20-core, 128 GB)", 699999],
  ["Gigabyte AI TOP Aero (20-core, 128 GB)", 735499, "", true], ["ASUS ProArt GR1X (20-core, 64 GB)", 900000, "", true], ["Dell XPS 16 Creator (20-core, 128 GB)", 949990]], credit: "Data: Digit, 24 Nov 2026" });
