#!/usr/bin/env node
/* GPU Atlas static build.
 * Generates one HTML page per product, guide pages, social preview images, sitemap.xml and robots.txt into dist/.
 *
 *   node scripts/build.cjs
 *
 * Environment:
 *   SITE_URL      Absolute site URL used for canonical links and the sitemap (default: https://gpuatlas.in)
 *   LINK_SUFFIX   Appended to internal directory links, e.g. "index.html" for hosts without directory indexes
 *   BUILD_DATE    YYYY-MM-DD used for sitemap lastmod (default: today)
 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const OUT = process.env.OUT_DIR ? path.resolve(process.env.OUT_DIR) : path.join(ROOT, "dist");
const SITE = (process.env.SITE_URL || "https://gpuatlas.in").replace(/\/$/, "");
const SUF = process.env.LINK_SUFFIX || "";
const BUILD_DATE = process.env.BUILD_DATE || new Date().toISOString().slice(0, 10);

// ---------- your own India price checks: data/india-prices.csv ----------
// Columns: date,card,shop,price,url,stock,condition,note  (see data/README.md). Bad rows are skipped with a warning; the build never fails on them.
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
function loadOwnPrices(file) {
  if (!fs.existsSync(file)) return null;
  const [head, ...body] = parseCsv(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  if (!head) return null;
  const col = Object.fromEntries(head.map((h, i) => [h.trim().toLowerCase(), i]));
  for (const k of ["date", "card", "shop", "price"]) if (col[k] == null) { console.warn(`! data/india-prices.csv: missing column "${k}"; ignoring the file`); return null; }
  const get = (r, k) => (col[k] == null ? "" : String(r[col[k]] ?? "").trim());
  const byDate = new Map(); let bad = 0;
  body.forEach((r, i) => {
    const date = get(r, "date"), card = get(r, "card").toLowerCase(), shop = get(r, "shop"), price = Number(get(r, "price").replace(/[₹,\s]/g, ""));
    const cond = (get(r, "condition") || "new").toLowerCase(), stock = (get(r, "stock") || "in").toLowerCase();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !card || !shop || !(price > 0)) { bad++; console.warn(`! data/india-prices.csv line ${i + 2}: needs a YYYY-MM-DD date, a card id, a shop and a price; skipped`); return; }
    if (cond !== "new") return; // used, refurbished and imported listings are never counted
    if (!byDate.has(date)) byDate.set(date, new Map());
    const m = byDate.get(date); if (!m.has(card)) m.set(card, []);
    m.get(card).push({ shop, v: Math.round(price), url: get(r, "url"), inStock: !/^(out|no|oos|out of stock|false|0)$/.test(stock), note: get(r, "note") });
  });
  const snapshots = [...byDate.keys()].sort().map((date) => {
    const prices = {}, shops = {};
    for (const [card, list] of byDate.get(date)) {
      list.sort((a, b) => (b.inStock - a.inStock) || a.v - b.v);
      shops[card] = list.map(({ shop, v, url, inStock }) => ({ shop, v, url, inStock }));
      const best = list.find((x) => x.inStock), low = list.slice().sort((a, b) => a.v - b.v)[0];
      const pick = best && best.v <= low.v ? best : low;
      const row = { v: pick.v, d: date, shop: pick.shop, url: pick.url };
      if (!pick.inStock) { row.oos = true; row.note = best ? `Out of stock at this price; in stock from ₹${best.v.toLocaleString("en-IN")} at ${best.shop}` : "Out of stock at this price"; }
      else if (pick.note) row.note = pick.note;
      prices[card] = row;
    }
    return { checked: date, prices, shops };
  });
  console.log(`Own price checks: ${snapshots.length} check date(s) from data/india-prices.csv${bad ? `, ${bad} row(s) skipped` : ""}`);
  return snapshots.length ? { snapshots } : null;
}
const OWN_PRICES = loadOwnPrices(path.join(ROOT, "data", "india-prices.csv"));

// ---------- load data in a sandbox that looks like a browser window ----------
const ctx = { window: OWN_PRICES ? { GPU_ATLAS_OWN_PRICES: OWN_PRICES } : {}, console };
vm.createContext(ctx);
for (const f of ["data.js", "data-amd.js", "data-meta.js", "data-apple.js", "shared.js"]) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, "assets", f), "utf8"), ctx, { filename: f });
}
// ---------- GPU catalogue: data/catalog/*.csv (one GPU per row, every row sourced) ----------
// Columns: id,name,brand,seg,series,arch,status,launch,msrp,chip,process,transistors,die,cores,base,boost,mem,memType,bus,bw,power,pcie,summary,sources
// Empty cells are left out, never estimated. Rows whose id already exists in the hand-written data are skipped.
function loadCatalog(dirPath) {
  if (!fs.existsSync(dirPath)) return { rows: [], sources: {} };
  const rows = [], sources = {}; const num = (v) => { const n = Number(String(v).replace(/[,\s]/g, "")); return v !== "" && isFinite(n) ? n : null; };
  for (const f of fs.readdirSync(dirPath).filter((x) => x.endsWith(".csv")).sort()) {
    const [head, ...body] = parseCsv(fs.readFileSync(path.join(dirPath, f), "utf8").replace(/^\uFEFF/, "")); if (!head) continue;
    const H = head.map((h) => h.trim()), get = (r, k) => { const i = H.indexOf(k); return i < 0 ? "" : String(r[i] ?? "").trim(); };
    body.forEach((r, n) => {
      const id = get(r, "id").toLowerCase(), name = get(r, "name"), brand = get(r, "brand"), seg = get(r, "seg") || "desktop";
      if (!/^[a-z0-9-]+$/.test(id) || !name || !brand) { console.warn(`! data/catalog/${f} line ${n + 2}: needs id, name and brand; skipped`); return; }
      const specs = {}; const put = (k, v) => { if (v !== null && v !== "") specs[k] = v; };
      put("chip", get(r, "chip")); put("process", get(r, "process")); put("transistors", num(get(r, "transistors"))); put("die", num(get(r, "die")));
      const cores = get(r, "cores"), cm = cores.match(/^([\d,]+)\s+CUDA cores?$/i), sm = cores.match(/^([\d,]+)\s+stream processors?$/i);
      if (cm) put("cuda", num(cm[1])); else if (sm) put("sp", num(sm[1])); else put("config", cores);
      put("base", num(get(r, "base"))); put("boost", num(get(r, "boost")));
      const mem = get(r, "mem"), mg = mem.match(/^([\d.]+)\s*GB$/i); put("mem", mg ? Number(mg[1]) : mem);
      put("memType", get(r, "memType")); put("bus", num(get(r, "bus"))); put("bw", num(get(r, "bw"))); put("power", num(get(r, "power"))); put("pcie", get(r, "pcie"));
      const keys = get(r, "sources").split(";").map((x) => x.trim()).filter(Boolean).map((x) => { const [t, u] = x.split("|").map((y) => y.trim()); if (!u) return null; const k = "cat-" + require("crypto").createHash("md5").update(u).digest("hex").slice(0, 10); sources[k] = { t: t || u, u }; return k; }).filter(Boolean);
      const launch = get(r, "launch");
      rows.push({ id, name, brand, seg, series: get(r, "series") || name, arch: get(r, "arch") || "", status: get(r, "status") || "legacy", launch: launch || "", msrp: num(get(r, "msrp")), specs, summary: get(r, "summary"), sources: keys, catalog: true });
    });
  }
  return { rows, sources };
}
const CATALOG = loadCatalog(path.join(ROOT, "data", "catalog"));
const CATALOG_JS = `(function(){var D=window.GPU_ATLAS;if(!D)return;var have={};D.list.forEach(function(g){have[g.id]=1});var S=${JSON.stringify(CATALOG.sources).replace(/</g, "\\u003c")};for(var k in S)D.SOURCES[k]=S[k];${JSON.stringify(CATALOG.rows).replace(/</g, "\\u003c")}.forEach(function(g){if(!have[g.id]){have[g.id]=1;D.list.push(g)}});})();\n`;
vm.runInContext(CATALOG_JS, ctx, { filename: "data-catalog.js" });
if (CATALOG.rows.length) console.log(`GPU catalogue: ${CATALOG.rows.length} row(s) from data/catalog`);
const D = ctx.window.GPU_ATLAS;
const S = ctx.window.GPU_SHARED.make(D);
if (OWN_PRICES) { const unknown = [...new Set(OWN_PRICES.snapshots.flatMap((x) => Object.keys(x.prices)))].filter((id) => !D.list.some((g) => g.id === id)); if (unknown.length) console.warn(`! data/india-prices.csv: unknown card id(s) ${unknown.join(", ")}; use the id from the card's URL (/gpu/<id>/)`); }
const { esc, fmtInt, fmtDate, fmtBw, fmtPower, money, priceIn, cores, coreLabel, badge, FIELDS, specVal, derived, fmtField, cls, keyStats } = S;
const LIST = D.list;
const BY_ID = Object.fromEntries(LIST.map((g) => [g.id, g]));
const COUNTRIES = D.COUNTRIES;

// ---------- helpers ----------
const TBL_LABEL = 'aria-label="Table (scrolls sideways on small screens)"';
const numberTables = (html) => { let n = 0; return html.split(TBL_LABEL).length > 2 ? html.replace(/aria-label="Table \(scrolls sideways on small screens\)"/g, () => `aria-label="Table ${++n} (scrolls sideways on small screens)"`) : html; };
const write = (rel, content) => { if (rel.endsWith(".html")) content = numberTables(content); const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, content); };
const copyDir = (from, to) => { fs.mkdirSync(to, { recursive: true }); for (const e of fs.readdirSync(from, { withFileTypes: true })) { const a = path.join(from, e.name), b = path.join(to, e.name); e.isDirectory() ? copyDir(a, b) : fs.copyFileSync(a, b); } };
const up = (depth) => "../".repeat(depth);
const dir = (p) => p + SUF; // internal directory link
const gpuUrl = (id) => `${SITE}/gpu/${id}/`;
const BRAND_COLOR = { NVIDIA: "#3f6b0a", AMD: "#a3171b", Intel: "#0b5ca8", Apple: "#3a3a3c" };
// Content hash of CSS/JS so browsers fetch fresh files after each change
const ASSET_V = require("crypto").createHash("sha1").update(fs.readdirSync(path.join(ROOT, "assets")).filter((f) => /\.(css|js)$/.test(f)).sort().map((f) => fs.readFileSync(path.join(ROOT, "assets", f))).join("")).digest("hex").slice(0, 10);
const INDEXNOW_KEY = "5f3c9a1e7b2d4c8a9e6f0b1d2c3a4e5f";
const pct = (a, b) => (b ? Math.round(((a - b) / b) * 100) : null);
const memText = (g) => { const m = g.specs.mem; if (m == null) return null; if (typeof m === "string") return m; return m >= 1000 ? `${(m / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })} TB` : `${m} GB`; };

function hasOg(id) { return fs.existsSync(path.join(OUT, "og", `${id}.png`)); }


// ---------- shared navigation and footer (static pages and the app shell use the same) ----------
const NAV = (p, app = false) => [["Price tracker", dir(`${p}price-drops/`), "prices"], ["India vs world", dir(`${p}india-vs-world/`), "world"], ["News", dir(`${p}news/`), "news"], ["Database", app ? "#database" : dir(p) || "./", "database"], ["GPU finder", dir(`${p}gpu-finder/`), "finder"], ["AI checker", dir(`${p}ai-checker/`), "ai"], ["Compare", app ? "#compare" : `${dir(p)}#compare`, "compare"], ["Guides", dir(`${p}guides/`), "guides"]];
function footerHtml(p, app = false) {
  const L = (href, text) => `<a href="${href}">${text}</a>`;
  const g = (sl) => dir(`${p}guides/${sl}/`);
  return `<footer class="site-footer">
    <div class="container footer-grid">
      <div class="f-brand"><img class="brand-logo on-light" src="${p}assets/brand/logo-light.png" alt="GPU Atlas" width="152" height="28"><img class="brand-logo on-dark" src="${p}assets/brand/logo-dark.png" loading="lazy" alt="" aria-hidden="true" width="151" height="28">
        <p>Independent GPU reference: specifications with a source for every number, prices by country, and tools that help you choose.</p></div>
      <div class="f-col"><h2>Explore</h2>${L(app ? "#database" : dir(p) || "./", "GPU database")}${L(dir(`${p}gpu-finder/`), "GPU finder")}${L(app ? "#compare" : `${dir(p)}#compare`, "Compare tool")}${L(dir(`${p}compare/`), "Head-to-heads")}${L(dir(`${p}ai-checker/`), "AI model checker")}${L(dir(`${p}architectures/`), "Architectures")}${L(dir(`${p}glossary/`), "Glossary")}</div>
      <div class="f-col"><h2>Brands</h2>${BRANDS.map((b) => L(dir(`${p}brands/${brandSlug(b)}/`), b)).join("")}</div>
      <div class="f-col"><h2>Guides</h2>${L(dir(`${p}best-gpu-india/`), "Best GPU by budget (India)")}${L(dir(`${p}best-gpu-under/`), "Quick answers: budget & AI")}${L(dir(`${p}laptop-gpus/`), "Laptop GPUs")}${L(dir(`${p}price-drops/`), "India price tracker")}${L(dir(`${p}gpu-price-ranking/`), "GPU price rankings")}${L(dir(`${p}gpu-prices-by-country/`), "GPU prices by country")}${L(dir(`${p}india-vs-world/`), "GPU prices: India vs world")}${L(dir(`${p}all-gpus/`), "Every GPU (A–Z by brand)")}${L(dir(`${p}news/`), "GPU news")}${L(g("how-much-vram-do-i-need"), "How much VRAM?")}${L(g("vram-for-local-llms"), "VRAM for local AI")}${L(g("launch-price-vs-street-price-2026"), "Launch vs street prices")}${L(dir(`${p}guides/`), "All guides")}</div>
      <div class="f-col"><h2>GPU Atlas</h2>${L(dir(`${p}about/`), "About")}${L(`mailto:${D.CONTACT}`, "Contact")}${L(dir(`${p}privacy/`), "Privacy")}${L(dir(`${p}terms/`), "Terms")}</div>
    </div>
    <div class="container footer-base"><span>© ${BUILD_DATE.slice(0, 4)} GPU Atlas · Data updated ${esc(D.updated)}</span><span id="gcViews" class="gc-views" hidden></span><span>Not affiliated with NVIDIA, AMD, Intel or Apple. Product names are trademarks of their owners.</span></div>${D.GOATCOUNTER ? `
  <script data-goatcounter="https://${D.GOATCOUNTER}.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>
  <script>(function(){if(!/(^|\.)gpuatlas\.in$/.test(location.hostname))return;var B="https://${D.GOATCOUNTER}.goatcounter.com/counter/",path=location.pathname.replace(/index\.html$/,"")||"/",n=function(x){return x?String(x.count||"").trim():"";};
    Promise.all([fetch(B+encodeURIComponent(path)+".json").then(function(r){return r.ok?r.json():null}).catch(function(){return null}),fetch(B+"TOTAL.json").then(function(r){return r.ok?r.json():null}).catch(function(){return null})]).then(function(r){
      var a=n(r[0]),t=n(r[1]),parts=[];if(a)parts.push(a+" views of this page");if(t)parts.push(t+" visits to GPU Atlas");if(!parts.length)return;
      var el=document.getElementById("gcViews");el.textContent=parts.join(" · ");el.hidden=false;
      document.querySelectorAll(".gc-page").forEach(function(x){if(a){x.textContent=a+" views";x.hidden=false;}});});})();</script>` : ""}
  </footer>`;
}

function layout({ title, desc, canonical, depth, body, og, jsonld, active }) {
  const p = up(depth);
  const nav = NAV(p);
  const ogImg = og ? `${SITE}/og/${og}.png` : `${SITE}/og/default.png`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(desc)}">
  <link rel="canonical" href="${esc(canonical)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="GPU Atlas">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:url" content="${esc(canonical)}">
  <meta property="og:image" content="${esc(ogImg)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="theme-color" content="#f4f5ff" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#0f0e2e" media="(prefers-color-scheme: dark)">
  <link rel="icon" href="${p}assets/brand/favicon.ico" sizes="any">
  <link rel="icon" type="image/png" sizes="32x32" href="${p}assets/brand/icon-32.png">
  <link rel="apple-touch-icon" href="${p}assets/brand/icon-180.png">
  <link rel="manifest" href="${p}assets/brand/site.webmanifest">
  <link rel="preload" href="${p}assets/fonts/schibsted-grotesk-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="${p}assets/fonts/unbounded-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="${p}assets/styles.css?v=${ASSET_V}">
  <link rel="alternate" type="application/rss+xml" title="GPU Atlas: India GPU prices" href="${SITE}/price-drops/feed.xml">
  <script>try{var t=localStorage.getItem("gpuatlas:theme");t=t?JSON.parse(t):(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");document.documentElement.setAttribute("data-theme",t)}catch(e){}</script>
${jsonld ? `  <script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, "\\u003c")}</script>\n` : ""}</head>
<body>
  <header class="site-header">
    <div class="container">
      <a class="brand" href="${dir(p) || "./"}" aria-label="GPU Atlas home"><img class="brand-logo on-light" src="${p}assets/brand/logo-light.png" alt="GPU Atlas" width="163" height="30"><img class="brand-logo on-dark" src="${p}assets/brand/logo-dark.png" loading="lazy" alt="" aria-hidden="true" width="162" height="30"></a>
      <nav class="nav" aria-label="Main">${nav.map(([l, h, k]) => `<a href="${h}"${k === "finder" ? ' class="cta"' : ""}${k === active ? ' aria-current="page"' : ""}>${l}</a>`).join("")}</nav>
      <button class="theme-switch" id="themeBtn" type="button" role="switch" aria-checked="false" aria-label="Dark theme"><span class="ts-track" aria-hidden="true"><svg class="ts-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg><svg class="ts-moon" viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg><span class="ts-knob"></span></span></button>
    </div>
  </header>
  <main><div class="container">
${body}
  </div></main>
  ${footerHtml(p)}
  <script>
  (function(){
    var b=document.getElementById("themeBtn");
    function cur(){return document.documentElement.getAttribute("data-theme")||"light";}
    function label(){b.setAttribute("aria-checked",cur()==="dark"?"true":"false");}
    label();
    b.addEventListener("click",function(){var n=cur()==="dark"?"light":"dark";document.documentElement.setAttribute("data-theme",n);try{localStorage.setItem("gpuatlas:theme",JSON.stringify(n))}catch(e){}label();});
    var c=document.getElementById("cmpBtn");
    var w=document.getElementById("watchBtn");
    if(w){var id=w.getAttribute("data-id"),now=+w.getAttribute("data-v"),n=document.getElementById("watchNote"),f=function(v){return"\u20b9"+Math.round(v).toLocaleString("en-IN");};
      var get=function(){try{return JSON.parse(localStorage.getItem("gpuatlas:watch")||"{}")}catch(e){return{}}},put=function(o){try{localStorage.setItem("gpuatlas:watch",JSON.stringify(o))}catch(e){}};
      var show=function(){var o=get(),on=!!o[id];w.setAttribute("aria-pressed",on);w.textContent=on?"Watching India price":"Watch India price";
        if(on){var was=o[id].v,c=Math.round((now-was)/was*100);n.textContent=c===0?"Price unchanged since you started watching ("+f(was)+").":(c<0?"Down ":"Up ")+Math.abs(c)+"% since you started watching ("+f(was)+" \u2192 "+f(now)+").";n.hidden=false;}else n.hidden=true;};
      w.addEventListener("click",function(){var o=get();if(o[id])delete o[id];else o[id]={v:now,d:new Date().toISOString().slice(0,10)};put(o);show();});show();}
    var bt=document.querySelector(".buy-tabs");
    if(bt){function gcc(){try{var z=Intl.DateTimeFormat().resolvedOptions().timeZone||"";if(/^Asia\\/(Kolkata|Calcutta)$/.test(z))return"IN";if(z==="Europe/London")return"GB";if(/^Australia\\//.test(z))return"AU";if(z==="Asia/Tokyo")return"JP";if(/^America\\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Montreal)$/.test(z))return"CA";if(/^Europe\\//.test(z))return"EU";}catch(e){}return"US";}var cc=gcc();try{var sv=localStorage.getItem("gpuatlas:country");if(sv)cc=JSON.parse(sv);}catch(e){}if(!/^(IN|US|GB)$/.test(cc))cc=cc==="EU"?"GB":"US";
      var pick=function(k){document.querySelectorAll(".buy-group").forEach(function(x){x.hidden=x.getAttribute("data-cc")!==k;});bt.querySelectorAll("button").forEach(function(b){b.setAttribute("aria-pressed",b.getAttribute("data-cc")===k);});};
      bt.hidden=false;bt.addEventListener("click",function(e){var b=e.target.closest("button");if(b)pick(b.getAttribute("data-cc"));});pick(cc);}
    if(c){c.addEventListener("click",function(){var id=c.getAttribute("data-id"),l=[];try{l=JSON.parse(localStorage.getItem("gpuatlas:compare")||"[]")}catch(e){}if(l.indexOf(id)<0&&l.length<4)l.push(id);try{localStorage.setItem("gpuatlas:compare",JSON.stringify(l))}catch(e){}location.href=c.getAttribute("data-href");});}
  })();
  </script>
</body>
</html>
`;
}

// ---------- product pages ----------
function describe(g) {
  const s = g.specs, bits = [];
  if (cores(g)) bits.push(`${fmtInt(cores(g))} ${coreLabel(g) === "CUDA" ? "CUDA cores" : coreLabel(g) === "Stream proc." ? "stream processors" : "shader ALUs"}`);
  if (memText(g)) bits.push(`${memText(g)}${typeof s.mem === "number" && s.memType ? " " + s.memType.split(" (")[0] : ""}`);
  if (s.bw) bits.push(fmtBw(s.bw));
  if (s.fp4 && !cores(g)) bits.push(`${s.fp4.split(" · ")[0]} FP4`);
  const pw = fmtPower(s); if (pw !== "—") bits.push(pw);
  let d = `${g.name} specs: ${bits.join(", ")}.`;
  if (g.launch && /\d{4}/.test(g.launch)) d += ` Launched ${fmtDate(g.launch)}${g.msrp ? ` at ${money(g.msrp, "US")}` : ""}.`;
  const n = Object.keys(g.prices || {}).length;
  d += n > 1 ? ` Official launch prices in ${n} countries, variants and sources.` : " Full spec sheet, variants and sources.";
  return d;
}

// ---------- Where to buy & review links (plain links only: no affiliate codes, no tracking, no copied content) ----------
const enc = encodeURIComponent;
const gsite = (q, domain) => `https://www.google.com/search?q=${enc(`${q} site:${domain}`)}`;
const BUYABLE = (g) => ["desktop", "laptop", "pro"].includes(g.seg) && ["current", "previous"].includes(g.status);
function buyQuery(g) {
  if (g.buyQ) return g.buyQ;
  let n = g.name.replace(/^(NVIDIA |GeForce |Intel |AMD )+/, "").replace(/\s*\(.*?\)\s*/g, " ").trim();
  if (g.seg === "laptop") return n.replace(/ Laptop GPU$/, "") + " laptop";
  n = n.replace(/ (Workstation|Server) Edition$/, "");
  return n + (g.seg === "desktop" ? " graphics card" : "");
}
const amz = (tld) => (q) => `https://www.amazon.${tld}/s?k=${enc(q)}`;
const STORES = {
  IN: { label: "India", card: [["Amazon.in", amz("in")], ["Flipkart", (q) => `https://www.flipkart.com/search?q=${enc(q)}`], ["MD Computers", (q) => gsite(q, "mdcomputers.in")], ["Vedant Computers", (q) => gsite(q, "vedantcomputers.com")], ["PrimeABGB", (q) => `https://www.primeabgb.com/?s=${enc(q)}&post_type=product`]],
    laptop: [["Amazon.in", amz("in")], ["Flipkart", (q) => `https://www.flipkart.com/search?q=${enc(q)}`], ["Croma", (q) => gsite(q, "croma.com")], ["Reliance Digital", (q) => gsite(q, "reliancedigital.in")], ["Vijay Sales", (q) => gsite(q, "vijaysales.com")]] },
  US: { label: "United States", card: [["Amazon.com", amz("com")], ["Newegg", (q) => `https://www.newegg.com/p/pl?d=${enc(q)}`], ["Best Buy", (q) => `https://www.bestbuy.com/site/searchpage.jsp?st=${enc(q)}`], ["B&H", (q) => `https://www.bhphotovideo.com/c/search?q=${enc(q)}`]],
    laptop: [["Amazon.com", amz("com")], ["Best Buy", (q) => `https://www.bestbuy.com/site/searchpage.jsp?st=${enc(q)}`], ["Newegg", (q) => `https://www.newegg.com/p/pl?d=${enc(q)}`], ["B&H", (q) => `https://www.bhphotovideo.com/c/search?q=${enc(q)}`]] },
  GB: { label: "United Kingdom", card: [["Amazon.co.uk", amz("co.uk")], ["Scan", (q) => `https://www.scan.co.uk/search?q=${enc(q)}`], ["Overclockers UK", (q) => gsite(q, "overclockers.co.uk")], ["Ebuyer", (q) => gsite(q, "ebuyer.com")]],
    laptop: [["Amazon.co.uk", amz("co.uk")], ["Currys", (q) => gsite(q, "currys.co.uk")], ["Scan", (q) => `https://www.scan.co.uk/search?q=${enc(q)}`], ["Box", (q) => gsite(q, "box.co.uk")]] }
};
const REVIEW_SITES = {
  card: [["TechPowerUp", "techpowerup.com"], ["Tom's Hardware", "tomshardware.com"], ["Guru3D", "guru3d.com"], ["KitGuru", "kitguru.net"], ["Digit (India)", "digit.in"]],
  laptop: [["Notebookcheck", "notebookcheck.net"], ["Tom's Hardware", "tomshardware.com"], ["Laptop Mag", "laptopmag.com"], ["Digit (India)", "digit.in"], ["91mobiles (India)", "91mobiles.com"]],
  pro: [["TechPowerUp", "techpowerup.com"], ["Tom's Hardware", "tomshardware.com"], ["Puget Systems", "pugetsystems.com"], ["ServeTheHome", "servethehome.com"]]
};
const ext = (href, text, extra = "") => `<a href="${esc(href)}" target="_blank" rel="noopener nofollow"${extra}>${esc(text)}</a>`;
function buyHtml(g) {
  if (!BUYABLE(g)) return "";
  const kind = g.seg === "laptop" ? "laptop" : "card", q = buyQuery(g);
  const groups = Object.entries(STORES).map(([cc, st]) => `<div class="buy-group" data-cc="${cc}"><h4>${esc(st.label)}</h4><ul class="buy-links">${st[kind].map(([n, f]) => `<li>${ext(f(q), n)}</li>`).join("")}</ul></div>`).join("");
  return `<section class="spec-group buy" id="where-to-buy"><h3>${g.seg === "laptop" ? "Find laptops with this GPU" : "Where to buy"}</h3>
    <p class="sub">Each link searches the shop for “${esc(q)}”. GPU Atlas isn't paid for these links and doesn't track clicks. ${g.seg === "laptop" ? "Check each laptop's GPU power limit (TGP) and memory in its spec sheet: the same GPU can be much slower in a thin laptop." : "Buy from authorised sellers and check the warranty and exact model before you pay."}</p>
    <div class="buy-tabs" role="group" aria-label="Choose country" hidden>${Object.entries(STORES).map(([cc, st]) => `<button type="button" class="seg-btn" data-cc="${cc}" aria-pressed="false">${esc(st.label)}</button>`).join("")}</div>
    <div class="buy-groups">${groups}</div></section>`;
}
function reviewsPanel(g) {
  const kind = g.seg === "laptop" ? "laptop" : g.seg === "pro" ? "pro" : g.seg === "desktop" ? "card" : null;
  const curated = g.reviews && g.reviews.length ? `<ul>${g.reviews.map((r) => `<li class="src"><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.outlet)}</a></li>`).join("")}</ul>` : "";
  if (!kind && !curated) return "";
  const q = `${shortName(g.name).replace(/\s*\(.*?\)\s*/g, " ").trim()} review`;
  const more = kind && !["rumored", "roadmap", "announced"].includes(g.status) ? `<p class="sub" style="margin:10px 0 4px">${curated ? "More reviews" : "Find reviews"} on:</p><ul class="chips-links">${REVIEW_SITES[kind].map(([n, d]) => `<li>${ext(gsite(q, d), n)}</li>`).join("")}<li>${ext(`https://www.youtube.com/results?search_query=${enc(q)}`, "YouTube")}</li></ul>` : "";
  return `<div class="panel"><h3>Independent reviews</h3>${curated}${more}<p class="sub" style="margin-top:6px">For performance, read reviews rather than spec sheets. GPU Atlas doesn't copy benchmark results.</p></div>`;
}


// ---------- Laptop GPU hub ----------
function laptopPage() {
  const depth = 1, p = up(depth);
  const link = (g) => `${p}gpu/${g.id}/${SUF}`;
  const lap = LIST.filter((g) => g.seg === "laptop" && !["rumored", "roadmap"].includes(g.status));
  const igpu = (g) => g.specs.memType === "Shared system memory";
  const cores = (g) => { const s = g.specs; return s.cuda ? `${fmtInt(s.cuda)} CUDA` : s.sp ? `${fmtInt(s.sp)} SPs (${s.cu} CUs)` : s.xe ? `${s.xe} Xe-cores` : "—"; };
  const gen = (g) => ({ "RTX 50": 5, "RTX 40": 4, "RTX 30": 3, "RTX 20": 2 }[g.series] || 0);
  const ord = (a, b) => gen(b) - gen(a) || (b.specs.cuda || b.specs.sp || b.specs.xe * 128 || 0) - (a.specs.cuda || a.specs.sp || a.specs.xe * 128 || 0);
  const rows = (list) => list.sort(ord).map((g) => `<tr><td><a class="model-link" href="${link(g)}">${esc(g.name)}</a><div class="sub">${esc(g.summary || "")}</div></td><td class="num">${igpu(g) ? "Shared" : g.specs.mem ? `${g.specs.mem} GB` : "—"}${g.specs.bus ? `<div class="sub">${g.specs.bus}-bit</div>` : ""}</td><td class="num">${esc(g.specs.powerRange || (igpu(g) ? "Part of the processor" : "—"))}</td><td>${esc(cores(g))}</td><td><a href="${link(g)}#where-to-buy">Find laptops</a></td></tr>`).join("");
  const head = `<thead><tr><th>GPU</th><th>Memory</th><th>Power range (TGP)</th><th>Cores</th><th><span class="sr-only">Shops</span></th></tr></thead>`;
  const cur = lap.filter((g) => g.status === "current" && !igpu(g)), ig = lap.filter(igpu), old = lap.filter((g) => g.status !== "current" && !igpu(g));
  const tbl = (h, sub, list) => list.length ? `<div class="section"><h2>${h}</h2>${sub ? `<p class="sub">${sub}</p>` : ""}<div class="table-wrap" tabindex="0" role="region" aria-label="Table (scrolls sideways on small screens)"><table class="data">${head}<tbody>${rows(list)}</tbody></table></div></div>` : "";
  const quick = cur.filter((g) => g.brand === "NVIDIA").sort(ord).map((g) => { const q = buyQuery(g); return `<li><b>${esc(shortName(g.name).replace(/ Laptop GPU$/, ""))}</b> ${STORES.IN.laptop.slice(0, 3).map(([n, f]) => ext(f(q), n)).join(" · ")}</li>`; }).join("");
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${dir(p) || "./"}">Database</a> / <a href="${dir(p + "guides/")}">Guides</a></nav>
    <div class="page-head"><p class="eyebrow">Laptops</p><h1>Laptop GPUs: specs, power limits and where to buy</h1>
      <p class="lead">Every laptop graphics chip in the database, from budget RTX 2050 and RTX 3050 laptops to the RTX 5090, plus the integrated graphics in thin-and-light laptops.</p>
      <div class="meta"><span>${lap.length} laptop GPUs</span><span>Updated ${esc(D.updated)}</span></div></div>
    <div class="section"><h2>Before you buy a gaming laptop</h2><ul class="facts">
      <li><b>The power limit matters as much as the name.</b> Laptop makers choose how much power the GPU gets (TGP). An RTX 5060 at 45 W can be far slower than the same RTX 5060 at 100 W. Look for the TGP in the laptop's spec sheet or review.</li>
      <li><b>Get at least 8 GB of graphics memory for new games.</b> 4 GB and 6 GB GPUs (RTX 2050, RTX 3050, RTX 4050) run out of memory in many recent games at higher settings.</li>
      <li><b>Integrated graphics share the laptop's RAM.</b> For chips like the Radeon 890M or Arc B390, buy a model with fast dual-channel memory and at least 16 GB.</li>
      <li><b>Read laptop reviews, not GPU reviews.</b> Cooling and power differ between models. Each GPU's page links to laptop review sites such as Notebookcheck.</li></ul></div>
    ${tbl("Current laptop GPUs", "", cur)}
    ${tbl("Integrated graphics", "Built into the processor, with no separate graphics memory. Good for light gaming and long battery life.", ig)}
    ${tbl("Previous generations", "Still sold in many budget and discounted laptops, especially in India.", old)}
    <div class="section"><h2>Shop RTX 50 laptops in India</h2><p class="sub">Search links only. GPU Atlas isn't paid for them and doesn't track clicks. More shops, and the US and UK, are on each GPU's page.</p><ul class="plain shop-quick">${quick}</ul></div>`;
  return layout({ title: "Laptop GPUs: RTX 50, RTX 40, RTX 30 and integrated graphics compared — GPU Atlas", desc: `Specs, power limits (TGP) and memory for ${lap.length} laptop GPUs from NVIDIA, AMD and Intel, with links to find laptops in India, the US and the UK.`, canonical: `${SITE}/laptop-gpus/`, depth, body, og: null, active: "laptops" });
}

// Every shop checked for this card on the latest own check date (from data/india-prices.csv).
function shopList(g) {
  const snap = [...IN_HIST].reverse().find((x) => x.shops && x.shops[g.id]); if (!snap) return "";
  const list = snap.shops[g.id];
  return `<div class="shops"><p class="shops-h"><b>Prices at Indian shops</b> <span class="sub">checked ${esc(fmtDate(snap.checked))}, new cards only</span></p><ul class="shop-list">${list.map((x) => `<li${x.inStock ? "" : ' class="oos"'}><span class="sl-shop">${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener nofollow">${esc(x.shop)}</a>` : esc(x.shop)}</span><span class="sl-stock">${x.inStock ? "In stock" : "Out of stock"}</span><b class="sl-v">${esc(inr(x.v))}</b></li>`).join("")}</ul></div>`;
}
// ---------- Search-friendly titles and an "on sale in India today" pointer for cards we don't track ----------
// Cards that never launched but whose chip is on sale in another product.
const ALT_FOR = { "arc-b770": "arc-pro-b70" };
const listJoin = (a) => a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} & ${a[a.length - 1]}`;
function pageTitle(g) {
  const r = inRow(g);
  if (r && !r.oos) return `${g.name} price in India: ${inr(r.v)} (${fmtDate(r.date)}), specs & deal check`;
  const full = new RegExp(`^(${g.brand}|GeForce|Radeon|TITAN|Apple|Intel|AMD|NVIDIA)\\b`, "i").test(g.name) ? g.name : `${g.brand} ${g.name}`;
  const nm = full.replace(/ \(unconfirmed\)$/, "");
  if (["rumored", "announced", "roadmap"].includes(g.status)) return `${nm}: release date, specs and latest status`;
  const dated = g.launch && /\d{4}/.test(g.launch);
  if (g.seg === "laptop") { const pw = fmtPower(g.specs); return `${nm}: specs${memText(g) ? `, ${memText(g)} VRAM` : ""}${pw !== "—" ? `, power (${pw})` : ""}${dated ? " & release date" : ""}`; }
  const parts = ["specs", dated ? "release date" : null, g.msrp ? `${money(g.msrp, "US")} launch price` : null, priceIn(g, "IN") != null ? "India price" : null].filter(Boolean);
  return `${nm}: ${listJoin(parts)}`;
}
// The closest current card on sale in India for a card we don't track (same brand first, nearest launch price).
function onSaleNow(g) {
  const r = inRow(g); if (r && !r.oos) return null;
  if (ALT_FOR[g.id]) { const a = BY_ID[ALT_FOR[g.id]]; return a ? { g: a, kind: "chip" } : null; }
  if (g.seg !== "desktop") return null;
  const pool = TRACKED().filter((x) => x.id !== g.id && !inRow(x).oos && x.msrp);
  if (!g.msrp) { const cheapest = pool.slice().sort((a, b) => inRow(a).v - inRow(b).v)[0]; return cheapest ? { g: cheapest, kind: "price", cheapest: true } : null; }
  const near = (list) => list.sort((a, b) => Math.abs(a.msrp - g.msrp) - Math.abs(b.msrp - g.msrp))[0];
  const same = near(pool.filter((x) => x.brand === g.brand)), any = near(pool.slice());
  const pick = same && Math.abs(same.msrp - g.msrp) / g.msrp <= 0.35 ? same : any;
  return pick ? { g: pick, kind: "price" } : null;
}
function productPage(g) {
  const depth = 2, p = up(depth), canonical = gpuUrl(g.id);
  const s = g.specs, d = derived(g);
  const siblings = LIST.filter((x) => x.seg === g.seg && x.series === g.series && x.brand === g.brand);
  const segList = LIST.filter((x) => x.seg === g.seg);
  const i = segList.indexOf(g);
  const prev = segList[i - 1], next = segList[i + 1];
  const link = (x) => `${p}gpu/${x.id}/${SUF}`;

  // similar products: same segment, closest US launch price, any brand
  const similar = g.msrp ? LIST.filter((x) => x !== g && x.seg === g.seg && x.msrp && !["rumored", "roadmap"].includes(x.status))
    .sort((a, b) => Math.abs(a.msrp - g.msrp) - Math.abs(b.msrp - g.msrp) || (b.launch > a.launch ? 1 : -1)).slice(0, 5) : [];

  const overview = [
    ["Brand", g.brand], ["Segment", D.SEGMENTS[g.seg]], ["Series", seriesFor(g) ? `<a href="${dir(p + "series/" + seriesFor(g).slug + "/")}">${esc(g.series)}</a>` : esc(g.series), true], ["Architecture", archFor(g) ? `<a href="${dir(p + "architectures/" + archFor(g).slug + "/")}">${esc(g.arch)}</a>` : esc(g.arch), true], ["Status", D.STATUS[g.status]], ["Launch", fmtDate(g.launch)],
    ["Launch price (US)", (g.msrp ? esc(money(g.msrp, "US")) : "—") + (g.priceNote ? `<span class="note">${esc(g.priceNote)}</span>` : ""), true]
  ];
  const groups = FIELDS.map(([title, fields]) => {
    const rows = fields.filter(([k]) => specVal(g, k) != null && specVal(g, k) !== "").map(([k, l]) => {
      const v = fmtField(k, specVal(g, k));
      const calc = s[k] == null && d[k] != null;
      return `<dt>${esc(l)}</dt><dd class="${cls(v)}">${esc(v)}${calc ? `<span class="note">${k === "fp32" ? "calculated from cores × boost clock" : "derived from SM count"}</span>` : ""}</dd>`;
    }).join("");
    return rows ? `<section class="spec-group"><h3>${esc(title)}</h3><dl class="specs">${rows}</dl></section>` : "";
  }).join("");

  const hasRegional = Object.keys(g.prices || {}).length > 0;
  const regional = hasRegional ? `<section class="spec-group"><h3>Launch price by country</h3><dl class="specs">${COUNTRIES.map((c) => {
    const v = priceIn(g, c.code);
    return `<dt>${esc(c.name)}</dt><dd class="${v == null ? "txt dim" : "num"}">${v == null ? "Not published" : esc(money(v, c.code))}</dd>`;
  }).join("")}</dl>${g.regionNote ? `<p class="sub" style="margin-top:8px">${esc(g.regionNote)}</p>` : ""}</section>` : "";

  const street = g.street && g.street.length ? `<section class="spec-group"><h3>Price check: launch vs. street</h3>${(() => { const d = IN_NOW && IN_NOW.prices[g.id] ? dealInfo(g) : null; if (!d) return "";
      return `<div class="deal-box"><p class="db-top">${dealPill(d)} <span class="db-price">${esc(inr(d.r.v))}</span> <span class="sub">lowest new price in India, ${esc(fmtDate(d.r.date))}</span></p>
      <p class="sub">${d.vsL != null ? `${d.vsL > 0 ? `${d.vsL}% above` : d.vsL < 0 ? `${-d.vsL}% below` : "Same as"} the ${esc(d.L.basis)}. ` : ""}Lowest we've tracked: ${esc(inr(d.low))}.${d.hist.length > 1 ? ` History: ${d.hist.map((h) => `${esc(fmtDate(h.d))} ${esc(inr(h.v))}`).join(", ")}.` : ""} <a href="${dir(up(2) + "price-drops/")}">All tracked prices</a></p></div>${shopList(g)}`; })()}
    <table class="street"><thead><tr><th>Country</th><th>Launch price</th><th>Reported street price</th><th>Change</th><th>Checked</th></tr></thead><tbody>${g.street.map((r) => {
      const c = COUNTRIES.find((x) => x.code === r.c); const lp = priceIn(g, r.c); const ch = lp != null ? pct(r.v, lp) : null; const src = D.SOURCES[r.src];
      return `<tr><td>${esc(c ? c.name : r.c)}${r.note ? `<div class="sub">${esc(r.note)}</div>` : ""}</td><td class="num">${lp != null ? esc(money(lp, r.c)) : "—"}</td><td class="num">${esc(money(r.v, r.c))}</td><td>${ch != null ? `<span class="up">${ch > 0 ? "+" : ""}${ch}%</span>` : "—"}</td><td><span class="sub">${esc(fmtDate(r.date))}${src ? ` · <a href="${esc(src.u)}" rel="noopener" target="_blank">source</a>` : ""}</span></td></tr>`;
    }).join("")}</tbody></table><p class="sub" style="margin-top:8px">Street prices are dated snapshots of the lowest new-card price reported by the named source. They change daily; India prices are checked weekly.</p>${streetChart(g)}</section>` : "";

  const variants = g.variants && g.variants.length ? `<section class="spec-group"><h3>Variants &amp; versions</h3>${g.variants.map((v) => `<div class="variant"><b>${esc(v.name)}</b><span>${esc(v.diff)}</span></div>`).join("")}</section>` : "";
  const sources = (g.sources || []).map((k) => D.SOURCES[k]).filter(Boolean);
  const issue = `mailto:${D.CONTACT}?subject=${encodeURIComponent("Spec error: " + g.name)}&body=${encodeURIComponent(`Page: ${canonical}\n\nWhat is wrong:\n\nCorrect value:\n\nSource (link to an official page if possible):\n`)}`;
  const ks = keyStats(g);

  const body = `
      <nav class="crumbs" aria-label="Breadcrumb"><a href="${dir(p) || "./"}">Database</a> / <a href="${dir(p + "brands/" + brandSlug(g.brand) + "/")}">${esc(g.brand)}</a> / ${esc(D.SEGMENTS[g.seg])} / ${esc(g.series)}</nav>
      <div class="detail-head">
        <div>
          <p class="eyebrow">${esc(g.brand)} · ${esc(D.SEGMENTS[g.seg])} · ${esc(g.arch)}</p>
          <h1>${esc(g.name)}</h1>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${badge(g.status)}<span class="sub">${esc(fmtDate(g.launch))}${g.msrp ? ` · ${esc(money(g.msrp, "US"))} at launch (US)` : ""}</span><span class="sub gc-page" hidden></span></div>
          <div class="checked">${g.checked ? `<span class="ok">Specs last checked ${esc(fmtDate(g.checked))}</span>` : `<span class="warn">Not yet re-checked against the official spec page</span>`}${g.checkNote ? `<span>${esc(g.checkNote)}</span>` : ""}<a href="${esc(issue)}" rel="noopener" target="_blank">Report an error</a></div>
        </div>
        <div class="actions"><button class="btn primary" id="cmpBtn" data-id="${esc(g.id)}" data-href="${dir(p) || "./"}#compare">Add to compare</button>${inRow(g) && !inRow(g).oos ? `<button class="btn" id="watchBtn" type="button" aria-pressed="false" data-id="${esc(g.id)}" data-v="${inRow(g).v}">Watch India price</button><p class="sub watch-note" id="watchNote" hidden></p>` : ""}</div>
      </div>
      ${g.summary ? `<p class="lead" style="margin-top:18px">${esc(g.summary)}</p>` : ""}
      ${g.status === "rumored" ? `<div class="callout">This product has not been announced. Details come from press reports and leaks and may be wrong.</div>` : ""}
      ${g.status === "roadmap" ? `<div class="callout">Roadmap item. Specifications are preliminary and may change before release.</div>` : ""}
      ${(() => { const o = onSaleNow(g); if (!o) return ""; const x = o.g, xr = inRow(x), lk = `${p}gpu/${x.id}/${SUF}`;
        return `<div class="buy-now">${o.kind === "chip" ? `<p><b>Available now on the same chip:</b> the <a href="${lk}">${esc(x.name)}</a>${x.launch ? `, launched ${esc(fmtDate(x.launch))}` : ""}${memText(x) ? `, with ${esc(memText(x))}` : ""}.</p>` : `<p><b>Want a new card you can buy today?</b> The ${o.cheapest ? "cheapest" : "closest"} current card we track in Indian shops is the <a href="${lk}">${esc(x.name)}</a>${memText(x) ? ` (${esc(memText(x))})` : ""} at <b>${esc(inr(xr.v))}</b>, checked ${esc(fmtDate(xr.date))}.${x.msrp && g.msrp ? ` It launched at ${esc(money(x.msrp, "US"))}, against ${esc(money(g.msrp, "US"))} for the ${esc(shortName(g.name))}.` : ""} <a href="${dir(p + "price-drops/")}">All India prices</a></p>`}</div>`; })()}
      ${ks.length ? `<div class="keystats">${ks.map((x) => `<div class="keystat"><div class="k">${esc(x.k)}</div><div class="v">${esc(x.v)}${x.u ? `<small>${esc(x.u)}</small>` : ""}</div></div>`).join("")}</div>` : ""}
      <div class="detail-grid">
        <div>
          <section class="spec-group"><h3>Overview</h3><dl class="specs">${overview.map(([k, v, raw]) => `<dt>${esc(k)}</dt><dd class="${["Launch", "Launch price (US)"].includes(k) ? "num" : "txt"}">${raw ? v : esc(v)}</dd>`).join("")}</dl></section>
          ${ladderChart(g, link)}
          ${regional}
          ${street}
          ${groups}
          ${variants}
          ${buyHtml(g)}
          ${(() => { const f = faqFor(g); return f.length ? `<section class="spec-group faq"><h3>Common questions</h3>${f.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</section>` : ""; })()}
        </div>
        <aside>
          ${siblings.length > 1 ? `<div class="panel"><h3>${esc(g.series)} family</h3><ul>${siblings.map((x) => `<li class="${x === g ? "here" : ""}">${x === g ? esc(x.name) : `<a href="${link(x)}">${esc(x.name)}</a>`}</li>`).join("")}</ul></div>` : ""}
          ${similar.length ? `<div class="panel"><h3>Similar launch price</h3><ul>${similar.map((x) => `<li><a href="${link(x)}">${esc(x.name)}</a> <span class="sub">${esc(money(x.msrp, "US"))}</span></li>`).join("")}</ul></div>` : ""}
          ${vsFor(g).length ? `<div class="panel"><h3>Head-to-head</h3><ul>${vsFor(g).slice(0, 10).map((v) => `<li><a href="${dir(p + "compare/" + v.slug + "/")}">${esc(vsName(v))}</a></li>`).join("")}${vsFor(g).length > 10 ? `<li><a href="${dir(p + "compare/")}"><b>All ${vsFor(g).length} comparisons</b></a></li>` : ""}</ul></div>` : ""}
          ${reviewsPanel(g)}
          <div class="panel"><h3>Sources</h3><ul>${sources.length ? sources.map((src) => `<li class="src">${src.u ? `<a href="${esc(src.u)}" target="_blank" rel="noopener">${esc(src.t)}</a>` : esc(src.t)}</li>`).join("") : "<li class='src'>Launch specifications</li>"}</ul></div>
        </aside>
      </div>
      <nav class="pager">
        <span>${prev ? `<a href="${link(prev)}"><span class="dir">Previous</span>${esc(prev.name)}</a>` : ""}</span>
        <span style="text-align:right">${next ? `<a href="${link(next)}"><span class="dir">Next</span>${esc(next.name)}</a>` : ""}</span>
      </nav>`;

  const jsonld = [
    { "@context": "https://schema.org", "@type": "WebPage", name: `${g.name} specifications`, description: g.summary || describe(g), url: canonical, dateModified: g.checked || BUILD_DATE, about: { "@type": "Thing", name: g.name, description: `${g.brand} ${D.SEGMENTS[g.seg]}` }, ...(hasOg(g.id) ? { primaryImageOfPage: `${SITE}/og/${g.id}.png` } : {}) },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "GPU database", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: g.brand, item: `${SITE}/brands/${brandSlug(g.brand)}/` },
      { "@type": "ListItem", position: 3, name: g.name, item: canonical }
    ] },
    ...(faqFor(g).length ? [{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faqFor(g).map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }] : [])
  ];
  return layout({ title: `${pageTitle(g)} — GPU Atlas`, desc: inRow(g) && !inRow(g).oos ? `The lowest in-stock price for the ${g.name}${memText(g) ? ` (${memText(g)})` : ""} in India is ${inr(inRow(g).v)}, checked ${fmtDate(inRow(g).date)}. See if it's a good deal, how the price has moved, and full specs.` : describe(g) + (() => { const o = onSaleNow(g); return o && o.kind === "price" ? ` On sale in India today: ${o.g.name} at ${inr(inRow(o.g).v)}.` : o ? ` Same chip on sale now: ${o.g.name}.` : ""; })(), canonical, depth, body, og: hasOg(g.id) ? g.id : null, jsonld, active: "database" });
}

// ---------- guides ----------
function priceCell(g, code) { const v = priceIn(g, code); return v == null ? `<span class="dim">—</span>` : esc(money(v, code)); }
function tableRows(rows, cols, depth) {
  const p = up(depth);
  return `<div class="table-wrap" tabindex="0" role="region" aria-label="Table (scrolls sideways on small screens)"><table class="data"><thead><tr>${cols.map((c) => `<th class="${c.n ? "n" : ""}">${esc(c.h)}</th>`).join("")}</tr></thead><tbody>${rows.map((g) => `<tr style="cursor:default">${cols.map((c) => `<td class="${c.n ? "n" : ""}">${c.f(g, p)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
const colModel = { h: "Model", f: (g, p) => `<a class="model-link" href="${p}gpu/${g.id}/${SUF}">${esc(g.name)}</a><div class="sub"><span class="brand-tag ${g.brand.toLowerCase()}">${esc(g.brand)}</span> ${esc(g.series)}</div>` };
const colMem = { h: "Memory", n: 1, f: (g) => `${esc(memText(g) || "—")}${typeof g.specs.mem === "number" && g.specs.memType ? `<div class="sub">${esc(g.specs.memType.split(" (")[0])}</div>` : ""}` };
const colBw = { h: "Bandwidth", n: 1, f: (g) => esc(fmtBw(g.specs.bw)) };
const colPower = { h: "Power", n: 1, f: (g) => esc(fmtPower(g.specs)) };
const colLaunch = { h: "Launch", n: 1, f: (g) => esc(fmtDate(g.launch)) };
const colUS = { h: "US launch", n: 1, f: (g) => priceCell(g, "US") };
const colIN = { h: "India launch", n: 1, f: (g) => priceCell(g, "IN") };
const colUK = { h: "UK launch", n: 1, f: (g) => priceCell(g, "GB") };
const colCores = { h: "Shader cores", n: 1, f: (g) => (cores(g) ? `${fmtInt(cores(g))}<div class="sub">${esc(coreLabel(g))}</div>` : "—") };


// ---------- charts (static SVG, themed through CSS variables in styles.css) ----------
const shortName = (n) => n.replace(/^(NVIDIA |GeForce |Radeon |Intel |AMD |Apple )+/, "");
const barPath = (x, y, w, h, r = 4) => { r = Math.min(r, w / 2, h / 2); return w <= 0 ? "" : `M${x},${y}h${w - r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 -${r},${r}h-${w - r}z`; };
const niceMax = (v) => { const p = Math.pow(10, Math.floor(Math.log10(v))); for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p; return 10 * p; };

// Price ladder: US launch prices of the product's family, the current product highlighted.
function ladderChart(g, link) {
  const fam = LIST.filter((x) => x.brand === g.brand && x.series === g.series && x.seg === g.seg && x.msrp).sort((a, b) => b.msrp - a.msrp);
  if (fam.length < 2 || !g.msrp) return "";
  const W = 640, L = 170, R = 70, rowH = 26, barH = 16, top = 8, H = top + fam.length * rowH + 22;
  const max = niceMax(Math.max(...fam.map((x) => x.msrp))), sx = (v) => (v / max) * (W - L - R);
  const ticks = [0, max / 2, max];
  const rows = fam.map((x, i) => {
    const y = top + i * rowH, here = x === g, w = sx(x.msrp);
    const mark = `<path d="${barPath(L, y + (rowH - barH) / 2, w, barH)}" class="${here ? "m-hi" : "m-lo"}"/>`;
    const lbl = `<text x="${L - 10}" y="${y + rowH / 2 + 4}" text-anchor="end" class="${here ? "t1 b" : "t2"}">${esc(shortName(x.name))}</text>`;
    const val = `<text x="${L + w + 8}" y="${y + rowH / 2 + 4}" class="${here ? "t1 b" : "t2"} num">${esc(money(x.msrp, "US"))}</text>`;
    const hit = `<rect x="0" y="${y}" width="${W}" height="${rowH}" class="hit"/>`;
    const body = `<g class="row"><title>${esc(x.name)}: ${esc(money(x.msrp, "US"))} US launch price (${esc(fmtDate(x.launch))})</title>${hit}${mark}${lbl}${val}</g>`;
    return here ? body : `<a href="${link(x)}">${body}</a>`;
  }).join("");
  const axis = ticks.map((t) => `<line x1="${L + sx(t)}" x2="${L + sx(t)}" y1="${top}" y2="${H - 20}" class="grid"/><text x="${L + sx(t)}" y="${H - 4}" text-anchor="middle" class="t3 num">${esc(money(t, "US"))}</text>`).join("");
  return `<section class="spec-group"><h3>Price ladder: ${esc(g.series)} family</h3>
    <figure class="viz"><svg viewBox="0 0 ${W} ${H}" role="group" aria-label="US launch prices of the ${esc(g.series)} family, ${esc(g.name)} highlighted">${axis}${rows}</svg>
    <figcaption class="sub">US launch prices (official MSRP at release). Select a bar to open that spec sheet.</figcaption></figure></section>`;
}

// Street price as change from launch price (0 = launch), so different currencies share one axis.
function streetChart(g) {
  const rows = (g.street || []).map((r) => ({ r, lp: priceIn(g, r.c), c: COUNTRIES.find((x) => x.code === r.c) })).filter((x) => x.lp);
  if (!rows.length) return "";
  const W = 640, L = 130, R = 70, rowH = 30, barH = 16, top = 8, H = top + rows.length * rowH + 24;
  const ch = rows.map((x) => ((x.r.v - x.lp) / x.lp) * 100);
  const hi = niceMax(Math.max(10, ...ch)), lo = Math.min(0, ...ch) < 0 ? -niceMax(-Math.min(...ch)) : 0;
  const sx = (v) => L + ((v - lo) / (hi - lo)) * (W - L - R);
  const step = niceMax(hi / 3), ticks = []; for (let v = 0; v <= hi + 1e-9; v += step) ticks.push(v); if (lo < 0) ticks.unshift(lo);
  const bars = rows.map((x, i) => {
    const y = top + i * rowH, v = ch[i], c = Math.round(v), x0 = sx(Math.min(0, v)), w = Math.abs(sx(v) - sx(0));
    const d = v >= 0 ? barPath(x0, y + (rowH - barH) / 2, w, barH) : `M${x0 + w},${y + (rowH - barH) / 2}h-${Math.max(w - 4, 0)}a4,4 0 0 0 -4,4v${barH - 8}a4,4 0 0 0 4,4h${Math.max(w - 4, 0)}z`;
    return `<g class="row"><title>${esc(x.c ? x.c.name : x.r.c)}: ${esc(money(x.r.v, x.r.c))} street vs ${esc(money(x.lp, x.r.c))} launch (${c > 0 ? "+" : ""}${c}%), ${esc(fmtDate(x.r.date))}</title>
      <rect x="0" y="${y}" width="${W}" height="${rowH}" class="hit"/><path d="${d}" class="m-hi"/>
      <text x="${L - 10}" y="${y + rowH / 2 + 4}" text-anchor="end" class="t2">${esc(x.c ? x.c.name : x.r.c)}</text>
      <text x="${(v >= 0 ? sx(v) + 8 : sx(0) + 8)}" y="${y + rowH / 2 + 4}" class="t1 num">${c > 0 ? "+" : ""}${c}%</text></g>`;
  }).join("");
  const axis = ticks.map((t) => `<line x1="${sx(t)}" x2="${sx(t)}" y1="${top}" y2="${H - 22}" class="${t === 0 ? "ref" : "grid"}"/><text x="${sx(t)}" y="${H - 6}" text-anchor="middle" class="t3 num">${t === 0 ? "Launch price" : (t > 0 ? "+" : "") + Math.round(t) + "%"}</text>`).join("");
  return `<figure class="viz" style="margin-top:14px"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Change from launch price to reported street price, by country">${axis}${bars}</svg>
    <figcaption class="sub">Change from the launch price to the reported street price, each in its own currency. Exact prices are in the table above.</figcaption></figure>`;
}

// Launch price over time: every desktop card with a US launch price, by brand (log scale).
const BRAND_SERIES = [["NVIDIA", "s1", "circle"], ["AMD", "s2", "square"], ["Intel", "s3", "triangle"]];
function shape(kind, x, y, cls) {
  if (kind === "square") return `<rect x="${x - 4.5}" y="${y - 4.5}" width="9" height="9" rx="1.5" class="${cls}"/>`;
  if (kind === "triangle") return `<path d="M${x},${y - 5.5}L${x + 5.5},${y + 4.5}L${x - 5.5},${y + 4.5}z" class="${cls}"/>`;
  return `<circle cx="${x}" cy="${y}" r="4.5" class="${cls}"/>`;
}
function timelineChart(depth) {
  const p = up(depth);
  const pts = LIST.filter((g) => g.seg === "desktop" && g.msrp && /^\d{4}-\d{2}/.test(g.launch || "") && !["rumored", "roadmap"].includes(g.status));
  const t = (g) => { const [y, m] = g.launch.split("-").map(Number); return y + (m - 0.5) / 12; };
  const W = 900, H = 460, L = 64, R = 20, T = 16, B = 40;
  const x0 = Math.floor(Math.min(...pts.map(t))), x1 = Math.ceil(Math.max(...pts.map(t)));
  const yTicks = [50, 100, 200, 500, 1000, 2000].filter((v) => v <= niceMax(Math.max(...pts.map((g) => g.msrp))) * 1.2);
  const y0 = Math.log10(Math.min(50, ...pts.map((g) => g.msrp))), y1 = Math.log10(Math.max(...yTicks, ...pts.map((g) => g.msrp)));
  const sx = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R), sy = (v) => T + (1 - (Math.log10(v) - y0) / (y1 - y0)) * (H - T - B);
  const grid = yTicks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}" class="grid"/><text x="${L - 8}" y="${sy(v) + 4}" text-anchor="end" class="t3 num">$${fmtInt(v)}</text>`).join("")
    + Array.from({ length: x1 - x0 + 1 }, (_, i) => x0 + i).map((yr) => `<text x="${sx(yr)}" y="${H - B + 20}" text-anchor="middle" class="t3 num">${yr}</text><line x1="${sx(yr)}" x2="${sx(yr)}" y1="${H - B}" y2="${H - B + 5}" class="grid"/>`).join("");
  const marks = BRAND_SERIES.map(([b, c, k]) => pts.filter((g) => g.brand === b).map((g) =>
    `<a href="${p}gpu/${g.id}/${SUF}"><g class="pt"><title>${esc(g.name)} — ${esc(money(g.msrp, "US"))}, ${esc(fmtDate(g.launch))}</title><circle cx="${sx(t(g))}" cy="${sy(g.msrp)}" r="11" class="hit"/>${shape(k, sx(t(g)), sy(g.msrp), "m-" + c)}</g></a>`).join("")).join("");
  const legend = `<div class="viz-legend">${BRAND_SERIES.map(([b, c, k]) => `<span><svg width="14" height="14" viewBox="-7 -7 14 14" aria-hidden="true">${shape(k, 0, 0, "m-" + c)}</svg>${b}</span>`).join("")}</div>`;
  const table = `<details class="viz-table"><summary>Show the data as a table</summary>${tableRows(pts.slice().sort((a, b) => a.launch < b.launch ? -1 : 1), [colModel, colLaunch, colUS], depth)}</details>`;
  return `<figure class="viz">${legend}<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="US launch price of desktop graphics cards by launch date and brand, logarithmic price scale"><line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="axis"/>${grid}${marks}</svg>
    <figcaption class="sub">Each mark is one desktop card at its official US launch price; the price axis is logarithmic so budget and flagship cards are both readable. Hover a mark for details, or select it to open the spec sheet. Apple chips are not included because Apple does not sell its GPUs separately.</figcaption>${table}</figure>`;
}


// ---------- SEO: head-to-head comparison pages ----------
const memNum = (g) => { const m = g.specs.mem; if (typeof m === "number") return m; const x = String(m || "").match(/(\d+)\s*GB/); return x ? Number(x[1]) : null; };
const VS_GROUPS = [
  { key: "desktop", label: "Desktop graphics cards", has: (g) => g.seg === "desktop" },
  { key: "laptop", label: "Laptop GPUs", has: (g) => g.seg === "laptop" },
  { key: "pro", label: "Workstation cards", has: (g) => g.seg === "pro" && !/laptop/.test(g.id) },
  { key: "pro-laptop", label: "Workstation laptop GPUs", has: (g) => g.seg === "pro" && /laptop/.test(g.id) },
  { key: "systems", label: "AI PCs and Macs", has: (g) => g.seg === "systems" },
  { key: "datacenter", label: "Data center", has: (g) => g.seg === "datacenter" },
  { key: "edge", label: "Edge and robotics", has: (g) => g.seg === "edge" }];
const VS = (() => {
  const pool = LIST.filter((g) => g.seg === "desktop" && g.msrp && ["current", "previous"].includes(g.status));
  const seen = new Set(), pairs = [];
  const add = (a, b) => { const [x, y] = [a, b].sort((p, q) => (p.brand + p.id < q.brand + q.id ? -1 : 1)); const k = `${x.id}-vs-${y.id}`; if (!seen.has(k)) { seen.add(k); pairs.push({ slug: k, a: x, b: y }); } };
  for (const g of pool.filter((x) => x.status === "current")) {
    // closest-priced current card from each other brand, and the next card up/down in its own family
    for (const b of ["NVIDIA", "AMD", "Intel"].filter((x) => x !== g.brand)) {
      const r = pool.filter((x) => x.brand === b && x.status === "current").sort((p, q) => Math.abs(p.msrp - g.msrp) - Math.abs(q.msrp - g.msrp))[0];
      if (r && Math.abs(r.msrp - g.msrp) / g.msrp <= 0.35) add(g, r);
    }
    const fam = pool.filter((x) => x.series === g.series && x.brand === g.brand && x !== g).sort((p, q) => Math.abs(p.msrp - g.msrp) - Math.abs(q.msrp - g.msrp));
    if (fam[0]) add(g, fam[0]);
    // its predecessor: same brand, previous status, closest price
    const prev = pool.filter((x) => x.brand === g.brand && x.status === "previous").sort((p, q) => Math.abs(p.msrp - g.msrp) - Math.abs(q.msrp - g.msrp))[0];
    if (prev && Math.abs(prev.msrp - g.msrp) / g.msrp <= 0.25) add(g, prev);
  }
  // Every pair of GPUs on the market today, within the same kind of product (desktop cards also include older cards we still track in Indian shops).
  const tracked = new Set(Object.keys(((D.IN_HISTORY || []).slice(-1)[0] || { prices: {} }).prices));
  const live = (g) => g.status === "current" || (g.seg === "desktop" && tracked.has(g.id));
  for (const grp of VS_GROUPS) { const list = LIST.filter((g) => live(g) && grp.has(g)); for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) add(list[i], list[j]); }
  return pairs;
})();
const vsFor = (g) => VS.filter((v) => v.a === g || v.b === g);
const vsName = (v) => `${shortName(v.a.name)} vs ${shortName(v.b.name)}`;

function vsPage(v) {
  const { a, b } = v, depth = 2, p = up(depth), canonical = `${SITE}/compare/${v.slug}/`;
  const link = (x) => `${p}gpu/${x.id}/${SUF}`;
  const keys = [["Architecture", (g) => g.arch], ["Launch", (g) => fmtDate(g.launch)], ["US launch price", (g) => g.msrp ? money(g.msrp, "US") : "—"],
    ...FIELDS.flatMap(([, f]) => f).filter(([k]) => [a, b].some((g) => specVal(g, k) != null && specVal(g, k) !== "")).map(([k, l]) => [l, (g) => { const x = specVal(g, k); return x == null || x === "" ? "—" : fmtField(k, x); }])];
  const rows = keys.map(([l, f]) => { const va = String(f(a)), vb = String(f(b)); const d = va !== vb && va !== "—" && vb !== "—" ? " diff" : ""; return `<tr><th scope="row">${esc(l)}</th><td class="${cls(va)}${d}">${esc(va)}</td><td class="${cls(vb)}${d}">${esc(vb)}</td></tr>`; }).join("");
  const inNow = (g) => { const r = inRow(g); return r ? `${inr(r.v)}${r.oos ? " (out of stock)" : ""}` : "—"; };
  const inRowHtml = inRow(a) || inRow(b) ? `<tr><th scope="row">India, lowest price this week</th><td class="num"><b>${esc(inNow(a))}</b></td><td class="num"><b>${esc(inNow(b))}</b></td></tr>` : "";
  const priceRows = inRowHtml + COUNTRIES.filter((c) => priceIn(a, c.code) != null || priceIn(b, c.code) != null).map((c) => `<tr><th scope="row">${esc(c.name)}</th><td class="num">${priceCell(a, c.code)}</td><td class="num">${priceCell(b, c.code)}</td></tr>`).join("");
  const facts = [];
  const ma = memNum(a), mb = memNum(b);
  if (a.msrp && b.msrp && a.msrp !== b.msrp) { const [c, e] = a.msrp < b.msrp ? [a, b] : [b, a]; facts.push(`${shortName(c.name)} launched at ${money(c.msrp, "US")} in the US, ${money(e.msrp - c.msrp, "US")} less than the ${shortName(e.name)} (${money(e.msrp, "US")}).`); }
  if (ma && mb && ma !== mb) { const [m, n] = ma > mb ? [a, b] : [b, a]; facts.push(`${shortName(m.name)} has more graphics memory: ${memNum(m)} GB against ${memNum(n)} GB. More memory helps at higher resolutions, with ray tracing and for local AI models.`); }
  if (a.specs.bw && b.specs.bw && a.specs.bw !== b.specs.bw) { const [m, n] = a.specs.bw > b.specs.bw ? [a, b] : [b, a]; facts.push(`${shortName(m.name)} has ${Math.round((m.specs.bw / n.specs.bw - 1) * 100)}% more memory bandwidth (${fmtBw(m.specs.bw)} vs ${fmtBw(n.specs.bw)}).`); }
  if (typeof a.specs.power === "number" && typeof b.specs.power === "number" && a.specs.power !== b.specs.power) { const [m, n] = a.specs.power > b.specs.power ? [a, b] : [b, a]; facts.push(`${shortName(m.name)} is rated for more power: ${m.specs.power} W against ${n.specs.power} W.`); }
  if (a.brand !== b.brand) facts.push(`Core counts are not comparable across brands (${coreLabel(a) || "cores"} vs ${coreLabel(b) || "cores"}), so use the independent reviews below for gaming and application performance.`);
  // ---- "Which should you buy in India?" worked out from the tracker and specs, so every comparison says something of its own ----
  const sh = (g) => shortName(g.name);
  const live = (g) => { const r = inRow(g); return r && !r.oos ? r.v : null; };
  const pa = live(a), pb = live(b), desk = (g) => g.seg === "desktop";
  const perGB = (g, v) => memNum(g) && v ? inr(Math.round(v / memNum(g))) : null;
  const verdict = [], faq = [];
  if (pa && pb) {
    const [c, e] = pa <= pb ? [a, b] : [b, a], pc = live(c), pe = live(e), gap = pe - pc, mc = memNum(c) || 0, me = memNum(e) || 0;
    if (gap === 0) verdict.push(`Both cost ${inr(pc)} in India this week, so pick on features below.`);
    else if (mc >= me) verdict.push(`<b>Better value in India: ${esc(sh(c))}.</b> It costs ${esc(inr(gap))} less (${Math.round(gap / pe * 100)}%) than the ${esc(sh(e))} and has ${mc > me ? `more graphics memory (${mc} GB vs ${me} GB)` : `the same ${mc} GB of graphics memory`}.`);
    else verdict.push(`<b>Cheaper in India: ${esc(sh(c))}</b>, by ${esc(inr(gap))} (${Math.round(gap / pe * 100)}%). <b>More memory: ${esc(sh(e))}</b> (${me} GB vs ${mc} GB), which helps at higher resolutions, with ray tracing and for local AI models.`);
    faq.push([`Which is cheaper in India, ${sh(a)} or ${sh(b)}?`, gap === 0 ? `Both cost ${inr(pc)} at their lowest in-stock price this week.` : `The ${sh(c)} is cheaper: ${inr(pc)} against ${inr(pe)} for the ${sh(e)}, a difference of ${inr(gap)}, at the lowest in-stock prices checked ${fmtDate(IN_NOW.checked)}.`]);
  } else if (pa || pb) {
    const [g, o] = pa ? [a, b] : [b, a];
    verdict.push(`Only the <b>${esc(sh(g))}</b> is tracked in Indian shops this week, at ${esc(inr(live(g)))}. ${inRow(o) && inRow(o).oos ? `The ${esc(sh(o))} was out of stock at its lowest price.` : `We don't track the ${esc(sh(o))} in India yet.`}`);
  }
  const ma2 = memNum(a), mb2 = memNum(b);
  const memWord = [a, b].some((g) => ["systems"].includes(g.seg)) ? "memory" : "graphics memory";
  if (ma2 && mb2) faq.push([`Which has more ${memWord === "memory" ? "memory" : "VRAM"}, ${sh(a)} or ${sh(b)}?`, ma2 === mb2 ? `Both have ${ma2} GB of ${memWord}.` : `The ${sh(ma2 > mb2 ? a : b)} has ${Math.max(ma2, mb2)} GB, against ${Math.min(ma2, mb2)} GB on the ${sh(ma2 > mb2 ? b : a)}.`]);
  if (desk(a) && desk(b) && psuFor(a) && psuFor(b)) faq.push([`What power supply do I need for the ${sh(a)} or ${sh(b)}?`, `For a typical gaming PC, about ${psuFor(a)} W for the ${sh(a)} (${a.specs.power} W card) and ${psuFor(b)} W for the ${sh(b)} (${b.specs.power} W card). Check the card maker's recommendation for your exact model.`]);
  const anyIn = !!(inRow(a) || inRow(b));
  const cardCol = (g) => { const v = live(g), d = inRow(g) ? dealInfo(g) : null, big = memNum(g) ? bigModel(memNum(g)) : null;
    return `<div class="wb-col"><h3><a href="${link(g)}">${esc(g.name)}</a></h3><dl>
      ${anyIn ? `<dt>Price in India</dt><dd>${v ? `<b>${esc(inr(v))}</b>` : inRow(g) && inRow(g).oos ? "Out of stock" : "Not tracked yet"}</dd>` : ""}
      ${d ? `<dt>Deal check</dt><dd>${dealPill(d)}</dd>` : ""}
      ${v && perGB(g, v) ? `<dt>Price per GB of memory</dt><dd>${esc(perGB(g, v))}</dd>` : ""}
      ${desk(g) && g.msrp ? `<dt>Best for</dt><dd>${esc(useFor(g))}</dd>` : ""}
      ${desk(g) && psuFor(g) ? `<dt>Power supply</dt><dd>${psuFor(g)} W or more</dd>` : ""}
      ${big ? `<dt>Largest AI model (4-bit)</dt><dd>${esc(big)}</dd>` : ""}</dl></div>`; };
  const buyBox = `<section class="section which-buy"><h2>${anyIn ? "Which should you buy in India?" : "At a glance"}</h2>${verdict.length ? `<p class="wb-verdict">${verdict.join(" ")}</p>` : ""}
    <div class="wb-grid">${cardCol(a)}${cardCol(b)}</div>${anyIn ? `<p class="sub">Prices are this week's lowest in-stock new-card prices in India (${esc(fmtDate(IN_NOW.checked))}). See the <a href="${dir(p + "price-drops/")}">price tracker</a> for history, or <a href="${dir(p + "ai-checker/")}">check an AI model</a>.</p>` : `<p class="sub"><a href="${dir(p + "ai-checker/")}">Check which AI models fit</a> in each one's memory.</p>`}</section>`;
  const faqHtml = faq.length ? `<section class="section faq"><h2>Questions</h2>${faq.map(([q, an]) => `<details><summary>${esc(q)}</summary><p>${esc(an)}</p></details>`).join("")}</section>` : "";
  const rev = (g) => (g.reviews || []).map((r) => `<li class="src"><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.outlet)}: ${esc(shortName(g.name))} review</a></li>`).join("");
  const more = VS.filter((x) => x !== v && (x.a === a || x.b === a || x.a === b || x.b === b)).slice(0, 8);
  const title = inRow(a) || inRow(b) ? `${vsName(v)}: price in India, specs and which to buy` : `${vsName(v)}: specs and price compared`;
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${dir(p) || "./"}">Database</a> / <a href="${dir(p + "compare/")}">Comparisons</a></nav>
    <div class="page-head"><p class="eyebrow">Head-to-head</p><h1>${esc(a.name)} vs ${esc(b.name)}</h1><div class="meta"><span>Updated ${esc(D.updated)}</span><span>Specifications from official sources</span></div></div>
    ${buyBox}
    <div class="section"><h2>Key differences</h2><ul class="facts">${facts.map((f) => `<li>${esc(f)}</li>`).join("")}</ul></div>
    <div class="section"><h2>Specifications</h2><div class="table-wrap" tabindex="0" role="region" aria-label="Table (scrolls sideways on small screens)"><table class="data vs"><thead><tr><th><span class="sr-only">Spec</span></th><th><a href="${link(a)}">${esc(a.name)}</a></th><th><a href="${link(b)}">${esc(b.name)}</a></th></tr></thead><tbody>${rows}</tbody></table></div><p class="sub" style="margin-top:8px">Values in bold differ between the two. A dash means the spec does not apply to that brand.</p></div>
    ${priceRows ? `<div class="section"><h2>Prices</h2><div class="table-wrap" tabindex="0" role="region" aria-label="Table (scrolls sideways on small screens)"><table class="data vs"><thead><tr><th><span class="sr-only">Price</span></th><th>${esc(shortName(a.name))}</th><th>${esc(shortName(b.name))}</th></tr></thead><tbody>${priceRows}</tbody></table></div></div>` : ""}
    ${faqHtml}
    ${rev(a) || rev(b) ? `<div class="section"><h2>Independent reviews</h2><ul class="plain">${rev(a)}${rev(b)}</ul></div>` : ""}
    <div class="section"><p>Not sure which to pick? Try the <a href="${dir(p + "gpu-finder/")}">GPU finder</a>. Full spec sheets: <a href="${link(a)}">${esc(a.name)}</a> · <a href="${link(b)}">${esc(b.name)}</a>.</p>
    ${more.length ? `<p class="sub">More comparisons: ${more.map((x) => `<a href="${dir(p + "compare/" + x.slug + "/")}">${esc(vsName(x))}</a>`).join(" · ")}</p>` : ""}</div>`;
  return layout({ title: `${title} — GPU Atlas`, desc: `${a.name} vs ${b.name}: ${inRow(a) || inRow(b) ? "which to buy in India at this week's prices, " : ""}side-by-side specifications, memory, bandwidth, power and launch prices, with links to independent reviews.`, canonical, depth, body, og: null, active: "compare",
    jsonld: [{ "@context": "https://schema.org", "@type": "WebPage", name: title, dateModified: BUILD_DATE, url: canonical },
      ...(faq.length ? [{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, an]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: an } })) }] : []),
      { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "GPU database", item: `${SITE}/` }, { "@type": "ListItem", position: 2, name: "Comparisons", item: `${SITE}/compare/` }, { "@type": "ListItem", position: 3, name: vsName(v), item: canonical }] }] });
}
function vsIndex() {
  const depth = 1, p = up(depth);
  const grpOf = (v) => VS_GROUPS.find((g) => g.has(v.a) && g.has(v.b)) || { key: "other", label: "Other comparisons" };
  const groups = []; VS.forEach((v) => { const g = grpOf(v); let x = groups.find((y) => y.key === g.key); if (!x) groups.push(x = { ...g, list: [] }); x.list.push(v); });
  groups.sort((x, y) => VS_GROUPS.findIndex((g) => g.key === x.key) - VS_GROUPS.findIndex((g) => g.key === y.key));
  const body = `<div class="page-head"><h1>GPU comparisons: every card on the market, head to head</h1><p class="lead">${VS.length} side-by-side comparisons of specs and prices, including this week's price in India where we track it. To line up three or four products, use the <a href="${dir(p) || "./"}#compare">compare tool</a>.</p></div>
    <nav class="rank-toc" aria-label="Jump to">${groups.map((g) => `<a href="#${g.key}">${esc(g.label)} (${g.list.length})</a>`).join("")}</nav>
    ${groups.map((g) => `<section class="section rank-sec" id="${g.key}"><h2>${esc(g.label)}</h2><ul class="vs-grid">${g.list.map((v) => `<li><a href="${dir(p + "compare/" + v.slug + "/")}">${esc(vsName(v))}</a></li>`).join("")}</ul></section>`).join("")}`;
  return layout({ title: "GPU comparisons: every current NVIDIA, AMD and Intel GPU head to head — GPU Atlas", desc: `${VS.length} head-to-head comparisons of current graphics cards, laptop GPUs, workstation cards and AI PCs: specs, memory, power and prices side by side, with Indian prices.`, canonical: `${SITE}/compare/`, depth, body, og: null, active: "compare" });
}

// ---------- SEO: brand hubs ----------
const BRANDS = ["NVIDIA", "AMD", "Intel", "Apple"];
const brandSlug = (b) => b.toLowerCase();
function brandPage(b) {
  const depth = 2, p = up(depth), canonical = `${SITE}/brands/${brandSlug(b)}/`;
  const list = LIST.filter((g) => g.brand === b);
  const segs = [...new Set(list.map((g) => g.seg))];
  const intro = { NVIDIA: "GeForce gaming cards, RTX PRO workstation cards, data-center accelerators, DGX systems and Jetson edge modules.", AMD: "Radeon RX gaming cards, Radeon PRO and Radeon AI PRO workstation cards, Instinct accelerators and Ryzen AI Max processors.", Intel: "Arc desktop graphics cards and Arc Pro workstation cards.", Apple: "M-series chips, whose GPUs are built into the chip and shared with the CPU through unified memory. Apple does not sell GPUs separately." }[b];
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${dir(p) || "./"}">Database</a> / Brands</nav>
    <div class="page-head"><p class="eyebrow">Brand</p><h1>Every ${esc(b)} GPU: specs and prices</h1><p class="lead">${list.length} ${esc(b)} products in the database: ${esc(intro)}</p><div class="meta">${BRANDS.filter((x) => x !== b).map((x) => `<a href="${dir(p + "brands/" + brandSlug(x) + "/")}">${x}</a>`).join("")}</div></div>
    ${segs.map((sg) => `<div class="section"><h2>${esc(D.SEGMENTS[sg])}</h2>${tableRows(list.filter((g) => g.seg === sg).sort((x, y) => (y.launch || "").localeCompare(x.launch || "") || (y.msrp || 0) - (x.msrp || 0)), [colModel, colLaunch, colMem, colBw, colPower, colUS], depth)}</div>`).join("")}`;
  return layout({ title: `${b} GPU list: every ${b} graphics card and chip with specs & prices — GPU Atlas`, desc: `All ${list.length} ${b} GPUs in GPU Atlas, by segment: launch dates, memory, bandwidth, power and official launch prices.`, canonical, depth, body, og: null, active: "database",
    jsonld: { "@context": "https://schema.org", "@type": "ItemList", name: `${b} GPUs`, numberOfItems: list.length, itemListElement: list.slice(0, 100).map((g, i) => ({ "@type": "ListItem", position: i + 1, url: gpuUrl(g.id), name: g.name })) } });
}


// ---------- GPU finder (interactive buying guide) ----------
function finderPage() {
  const depth = 1, p = up(depth), canonical = `${SITE}/gpu-finder/`;
  const pick = LIST.filter((g) => g.status === "current" && ((g.seg === "desktop" && g.msrp) || (g.seg === "pro" && Object.keys(g.prices || {}).length) || g.brand === "Apple"));
  const data = pick.map((g) => ({
    id: g.id, n: g.name, b: g.brand, seg: g.seg, mem: memNum(g), bw: typeof g.specs.bw === "number" ? g.specs.bw : null,
    w: typeof g.specs.power === "number" ? g.specs.power : null, us: g.msrp || null, pr: g.prices || {},
    st: Object.fromEntries((g.street || []).filter((r) => !r.oos).map((r) => [r.c, [r.v, fmtDate(r.date)]])), rv: (g.reviews || []).slice(0, 3).map((r) => [r.outlet, r.url]),
    gc: g.specs.gcores || null, plat: g.specs.platform || "", u: `${p}gpu/${g.id}/${SUF}`,
    vs: vsFor(g).slice(0, 2).map((v) => [vsName(v), `${p}compare/${v.slug}/${SUF}`])
  }));
  const countries = COUNTRIES.map((c) => ({ c: c.code, n: c.name, sym: money(0, c.code).replace(/0$/, ""), loc: c.cur === "INR" ? "en-IN" : "en-US" }));
  const tile = (v, t, d) => `<button type="button" class="opt" data-v="${v}"><b>${t}</b><span>${d}</span></button>`;
  const step = (n, title, inner, cls = "") => `<li class="step ${cls}"><span class="step-n" aria-hidden="true">${n}</span><div class="step-body"><h2>${title}</h2>${inner}</div></li>`;
  const body = `<div class="finder-hero"><h1>Find the right graphics card</h1>
    <p class="lead">Tell us what you'll do with it and what you can spend. You'll get a shortlist of current cards, the reasons for each, and reviews to read before you buy.</p></div>
  <div class="finder">
    <ol class="steps">
      ${step(1, "What will you use it for?", `<div class="opts" data-k="use">${tile("g1080", "1080p gaming", "High frame rates on a Full HD monitor")}${tile("g1440", "1440p gaming", "The sweet spot for most players")}${tile("g4k", "4K gaming", "Maximum detail on a big screen")}${tile("create", "Editing &amp; 3D", "Video, photo and 3D rendering")}${tile("ai", "Local AI", "Running LLMs and image models yourself")}</div>`)}
      ${step(2, "Which computer is it for?", `<div class="opts two" data-k="plat">${tile("pc", "Windows or Linux PC", "You'll buy a graphics card")}${tile("mac", "Mac", "The GPU comes with the chip you choose")}</div>`)}
      ${step(3, "How much can you spend?", `<div class="fbudget">
          <div class="fbudget-top"><select id="fcc" aria-label="Country" autocomplete="off">${countries.map((c) => `<option value="${c.c}">${esc(c.n)}</option>`).join("")}</select>
            <output id="fbudout" for="frange" class="fbudget-out">No limit</output></div>
          <input id="frange" type="range" min="0" step="10" aria-label="Budget" autocomplete="off">
          <div class="fbudget-foot"><span id="ffit" class="sub"></span><label class="sub exact">Exact amount <span class="money-in"><span id="fsym">$</span><input id="fbud" type="number" min="0" inputmode="numeric" placeholder="Any" autocomplete="off"></span></label></div>
          <label class="check"><input type="checkbox" id="fstreet" checked autocomplete="off"> Compare with today's street price where we have one</label></div>`, "pc-only")}
      ${step(4, "Any brand preference?", `<div class="seg" data-k="brand"><button type="button" data-v="any">No preference</button><button type="button" data-v="NVIDIA">NVIDIA</button><button type="button" data-v="AMD">AMD</button><button type="button" data-v="Intel">Intel</button></div>`, "pc-only")}
      ${step(5, "What power supply do you have?", `<div class="seg" data-k="psu"><button type="button" data-v="">Not sure</button>${[450, 550, 650, 750, 850, 1000].map((w) => `<button type="button" data-v="${w}">${w} W</button>`).join("")}</div>
          <p class="sub hint">We allow about 250 W for the rest of the PC. Check the card maker's recommended supply before you buy.</p>`, "pc-only")}
    </ol>
    <aside class="shortlist" aria-labelledby="slh"><div class="sl-head"><h2 id="slh">Your shortlist</h2><p id="fsum" class="sub"></p></div><div id="fres" aria-live="polite"></div><div class="sl-actions"><button type="button" class="btn" id="fshare">Copy link to these results</button><button type="button" class="btn ghost" id="freset">Start over</button></div></aside>
  </div>
  <div class="section finder-method"><h2>How the finder chooses</h2><ul class="facts">
    <li><b>Memory first.</b> We look for at least 8 GB for 1080p, 12 GB for 1440p and editing, and 16 GB for 4K and local AI. Cards with less are flagged, not hidden.</li>
    <li><b>Then the highest tier you can afford.</b> Within a brand's lineup, a higher launch price means a faster card. Across brands we don't claim which is faster, because GPU Atlas doesn't copy benchmarks; each pick links to independent reviews.</li>
    <li><b>No overspending on lower resolutions.</b> Above about $400 at launch for 1080p and $700 for 1440p, a pricier card adds little you would notice at that resolution, so the finder ranks it lower.</li>
    <li><b>Local AI</b> ranks by memory, then memory bandwidth, and includes workstation cards. <b>Editing</b> gives NVIDIA a small lift because more creative apps support CUDA.</li>
    <li><b>Prices</b> are the official launch price in your country, or the dated street price when that box is ticked. Check a retailer before buying.</li></ul></div>
  <script type="application/json" id="fdata">${JSON.stringify({ cards: data, countries }).replace(/</g, "\\u003c")}</script>
  <script>
  (function(){
    var D=JSON.parse(document.getElementById("fdata").textContent), C={}; D.countries.forEach(function(c){C[c.c]=c;});
    function gcc(){try{var z=Intl.DateTimeFormat().resolvedOptions().timeZone||"";if(/^Asia\\/(Kolkata|Calcutta)$/.test(z))return"IN";if(z==="Europe/London")return"GB";if(/^Australia\\//.test(z))return"AU";if(z==="Asia/Tokyo")return"JP";if(/^America\\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Montreal)$/.test(z))return"CA";if(/^Europe\\//.test(z))return"EU";}catch(e){}return"US";}
    var DEF; DEF={use:"g1440",plat:"pc",brand:"any",cc:(function(){try{var v=localStorage.getItem("gpuatlas:country");if(v)return JSON.parse(v);}catch(e){}return gcc();})(),bud:"",street:true,psu:""}; if(!C[DEF.cc])DEF.cc="US"; var st=Object.assign({},DEF);
    // A shared link (#use=...) opens with its answers once; the hash is then cleared, so a refresh starts fresh.
    try{if("scrollRestoration" in history)history.scrollRestoration="manual";
      var nav=performance.getEntriesByType&&performance.getEntriesByType("navigation")[0];
      if(location.hash.length>1&&!(nav&&nav.type==="reload")){new URLSearchParams(location.hash.slice(1)).forEach(function(v,k){if(k in st)st[k]=(k==="street")?v!=="0":v;});}
      if(location.hash)history.replaceState(null,"",location.pathname+location.search);}catch(e){}
    function shareUrl(){return location.origin+location.pathname+"#"+new URLSearchParams({use:st.use,plat:st.plat,brand:st.brand,cc:st.cc,bud:st.bud,street:st.street?"1":"0",psu:st.psu}).toString();}
    var $=function(id){return document.getElementById(id);};
    var NEED={g1080:8,g1440:12,g4k:16,create:12,ai:16}, USE={g1080:"1080p gaming",g1440:"1440p gaming",g4k:"4K gaming",create:"editing and 3D",ai:"local AI"};
    var reduce=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches, lastTop=null;
    function fmt(v,cc){var c=C[cc||st.cc];return c.sym+Number(v).toLocaleString(c.loc,{maximumFractionDigits:0});}
    function esc(s){return String(s).replace(/[&<>"]/g,function(m){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[m];});}
    function bwTxt(v){return v>=1000?(v/1000).toLocaleString("en-US",{maximumFractionDigits:2})+" TB/s":v+" GB/s";}
    function price(g){var s=st.street&&g.st[st.cc];if(s)return{v:s[0],kind:"Street price, "+s[1]};var l=g.pr[st.cc];return l!=null?{v:l,kind:"Launch price in "+C[st.cc].n}:null;}
    var CAP={g1080:400,g1440:700};
    function tier(us){var c=CAP[st.use];return!c||us<=c?us:c-(us-c)*0.1;}
    function score(g){var m=g.mem||0,sc=st.use==="ai"?m*1000+(g.bw||0):tier(g.us||0)*(st.use==="create"&&g.b==="NVIDIA"?1.15:1);return m<NEED[st.use]?sc*0.5:sc;}
    function pool(){return D.cards.filter(function(g){return g.b!=="Apple"&&(g.seg==="desktop"||(st.use==="ai"&&g.seg==="pro"))&&(st.brand==="any"||g.b===st.brand);});}
    function fitsPsu(g){var psu=Number(st.psu)||0;return!psu||!g.w||g.w+250<=psu;}
    function rangeMax(){var ps=pool().map(price).filter(Boolean).map(function(x){return x.v;});var m=ps.length?Math.max.apply(null,ps):1000;var stepv=st.cc==="IN"||st.cc==="JP"?1000:10;return Math.ceil(m/stepv)*stepv;}
    function meter(label,val,max,mark,txt,bad){var pct=Math.max(2,Math.min(100,val/max*100));return'<div class="meter'+(bad?" bad":"")+'"><span class="m-l">'+label+'</span><span class="m-bar"><i style="width:'+pct+'%"></i>'+(mark!=null?'<em style="left:'+Math.min(100,mark/max*100)+'%"></em>':"")+'</span><span class="m-v">'+txt+'</span></div>';}
    function card(g,rank,pr,extra){
      var need=NEED[st.use],bud=Number(st.bud)||0,psu=Number(st.psu)||0,m=g.mem||0,ms=[];
      if(m)ms.push(meter("Memory",m,Math.max(32,m,need*2),need,m+" GB",m<need));
      if(pr&&bud)ms.push(meter("Budget",pr.v,bud,null,Math.round(pr.v/bud*100)+"% of budget",false));
      if(g.w&&psu)ms.push(meter("Power",g.w+250,psu,null,"~"+(g.w+250)+" of "+psu+" W",g.w+250>psu));
      if(g.bw&&st.use==="ai")ms.push(meter("Bandwidth",g.bw,Math.max(1800,g.bw),null,bwTxt(g.bw),false));
      return'<article class="pick'+(rank===0?" top":"")+'" data-id="'+g.id+'"><div class="pick-head"><div><span class="pick-rank">'+(rank===0?"Best match":"Also consider")+'</span><h3><a href="'+g.u+'">'+esc(g.n)+'</a></h3></div>'
        +(pr?'<div class="pick-price"><b>'+fmt(pr.v)+'</b><span>'+esc(pr.kind)+'</span></div>':"")+'</div>'
        +(ms.length?'<div class="meters">'+ms.join("")+'</div>':"")
        +(m&&m<need?'<p class="pick-warn">'+m+' GB is below the '+need+' GB we suggest for '+USE[st.use]+'.</p>':"")
        +(extra.length?'<ul class="why">'+extra.map(function(w){return"<li>"+w+"</li>";}).join("")+'</ul>':"")
        +'<div class="pick-links"><a href="'+g.u+'">Full specs</a>'+g.vs.map(function(v){return'<a href="'+v[1]+'">'+esc(v[0])+'</a>';}).join("")+(g.rv.length?'<span class="rv">Reviews: '+g.rv.map(function(r){return'<a href="'+r[1]+'" target="_blank" rel="noopener">'+esc(r[0])+'</a>';}).join(", ")+'</span>':"")+'</div></article>';}
    function sync(){
      document.querySelectorAll("[data-k]").forEach(function(c){var k=c.getAttribute("data-k");c.querySelectorAll("button").forEach(function(b){b.setAttribute("aria-pressed",b.getAttribute("data-v")===String(st[k]));});});
      document.querySelectorAll(".pc-only").forEach(function(f){f.hidden=st.plat==="mac";});
      var mx=rangeMax(),r=$("frange");r.max=mx;r.step=st.cc==="IN"||st.cc==="JP"?1000:10;r.value=st.bud?Math.min(Number(st.bud),mx):mx;
      r.style.setProperty("--fill",(r.value/mx*100)+"%");
      $("fbudout").textContent=st.bud?fmt(st.bud):"No limit";
      $("fcc").value=st.cc;if(document.activeElement!==$("fbud"))$("fbud").value=st.bud;$("fstreet").checked=st.street;$("fsym").textContent=C[st.cc].sym;
      render();}
    function flash(){var t=document.querySelector(".pick.top");if(!t)return;var id=t.getAttribute("data-id");if(id!==lastTop&&lastTop!==null&&!reduce){t.classList.add("flash");}lastTop=id;}
    function render(){
      var out=$("fres"),sum=$("fsum");
      if(st.plat==="mac"){
        var macs=D.cards.filter(function(g){return g.b==="Apple";});
        var pickId={g1080:"apple-m5",g1440:"apple-m5-pro",g4k:"apple-m5-max",create:"apple-m5-max",ai:"apple-m5-ultra"}[st.use];
        var order=macs.filter(function(g){return g.id===pickId;}).concat(macs.filter(function(g){return g.id!==pickId;}).sort(function(a,b){return Math.abs((a.mem||0)-NEED[st.use]*4)-Math.abs((b.mem||0)-NEED[st.use]*4);})).slice(0,3);
        sum.textContent="Mac chips for "+USE[st.use]+". On a Mac you pick the GPU when you pick the chip.";
        out.innerHTML=(st.use.charAt(0)==="g"?'<p class="note">Fewer games run on macOS than on Windows, so check your games first.</p>':"")+order.map(function(g,i){return card(g,i,null,[g.gc+"-core GPU, up to "+g.mem+" GB of unified memory shared with the CPU",bwTxt(g.bw)+" memory bandwidth","In: "+esc(g.plat)]);}).join("");
        flash();return;}
      var bud=Number(st.bud)||0,need=NEED[st.use],P=pool();
      var noPrice=P.filter(function(g){return!price(g);}).length, priced=P.filter(function(g){return price(g);});
      var inBud=priced.filter(function(g){return(!bud||price(g).v<=bud)&&fitsPsu(g);}).sort(function(a,b){return score(b)-score(a)||price(a).v-price(b).v;});
      $("ffit").innerHTML="<b>"+inBud.length+"</b> of "+priced.length+" current cards fit";
      sum.textContent="For "+USE[st.use]+(bud?", up to "+fmt(bud):"")+(st.brand!=="any"?", "+st.brand+" only":"")+(st.psu?", "+st.psu+" W supply":"")+".";
      var notes=[];
      if(noPrice&&st.cc!=="US")notes.push(noPrice+" card"+(noPrice>1?"s have":" has")+" no official "+esc(C[st.cc].n)+" price yet and "+(noPrice>1?"are":"is")+" left out. Choose United States to include them.");
      var top=inBud.slice(0,3);
      if(!top.length){var cheap=priced.slice().sort(function(a,b){return price(a).v-price(b).v;})[0];
        out.innerHTML='<div class="empty"><b>Nothing fits yet.</b><p>No current card comes in under '+fmt(bud)+(st.psu?" on a "+st.psu+" W supply":"")+'.'+(cheap?' The lowest-priced option is the <a href="'+cheap.u+'">'+esc(cheap.n)+'</a> at '+fmt(price(cheap).v)+'. Raise your budget, or try another brand.':"")+'</p></div>';lastTop=null;return;}
      var html=top.map(function(g,i){var pr=price(g),ex=[];
        if(st.use==="create"&&g.b==="NVIDIA")ex.push("CUDA acceleration in Blender, Premiere Pro and DaVinci Resolve.");
        if(st.use==="ai"&&g.bw)ex.push("Bandwidth sets how quickly a model generates text.");
        if(g.w&&!st.psu)ex.push("Rated "+g.w+" W; plan for a "+(Math.ceil((g.w+250)/50)*50)+" W or larger supply.");
        if(g.seg==="pro")ex.push("Workstation card: certified drivers and more memory, at a higher price.");
        return card(g,i,pr,ex);}).join("");
      var t=top[0],upc=priced.filter(function(g){return fitsPsu(g)&&bud&&price(g).v>bud&&price(g).v<=bud*1.25&&score(g)>score(t);}).sort(function(a,b){return price(a).v-price(b).v;})[0];
      if(upc)notes.push('Stretch to '+fmt(price(upc).v)+' and the <a href="'+upc.u+'">'+esc(upc.n)+'</a> is the next step up'+(upc.mem>t.mem?", with "+upc.mem+" GB of memory":"")+'.');
      out.innerHTML=html+notes.map(function(n){return'<p class="note">'+n+'</p>';}).join("");flash();}
    document.querySelectorAll("[data-k]").forEach(function(c){c.addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;st[c.getAttribute("data-k")]=b.getAttribute("data-v");sync();});});
    $("fcc").addEventListener("change",function(){st.cc=this.value;st.bud="";sync();});
    $("frange").addEventListener("input",function(){st.bud=Number(this.value)>=Number(this.max)?"":this.value;sync();});
    $("fbud").addEventListener("input",function(){st.bud=this.value;sync();});
    $("fstreet").addEventListener("change",function(){st.street=this.checked;sync();});
    function resetAll(smooth){st=Object.assign({},DEF);lastTop=null;$("fbud").value="";sync();window.scrollTo({top:0,behavior:smooth&&!reduce?"smooth":"auto"});}
    $("freset").addEventListener("click",function(){resetAll(true);});
    // Coming back to the page (back/forward cache, or a restored tab) also starts fresh
    window.addEventListener("pageshow",function(e){if(e.persisted)resetAll(false);});
    // Clicking "GPU finder" in the menu while already on this page starts over too
    document.querySelectorAll('.nav a.cta').forEach(function(a){a.addEventListener("click",function(e){var norm=function(x){return x.replace(/index\.html$/,"");};if(norm(a.pathname)===norm(location.pathname)){e.preventDefault();resetAll(true);}});});
    $("fshare").addEventListener("click",function(){var u=shareUrl(),b=this;function done(){b.textContent="Link copied";setTimeout(function(){b.textContent="Copy link to these results";},1800);}
      if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(u).then(done,function(){prompt("Copy this link:",u);});}else{prompt("Copy this link:",u);}});
    sync();
  })();
  </script>`;
  return layout({ title: "Which graphics card should I buy? GPU finder for 2026 — GPU Atlas", desc: "Answer five quick questions — use, budget in your currency, brand and power supply — and get a shortlist of current NVIDIA, AMD and Intel graphics cards, or the right Apple chip for a Mac.", canonical, depth, body, og: null, active: "finder",
    jsonld: { "@context": "https://schema.org", "@type": "WebApplication", name: "GPU finder", applicationCategory: "UtilitiesApplication", operatingSystem: "Any", url: canonical, offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } } });
}

const isCurrentDesktop = (g) => g.seg === "desktop" && ["current"].includes(g.status);
const GUIDES = [
  {
    slug: "graphics-card-launch-prices-over-time",
    title: "Graphics card launch prices over time, 2016–2026",
    short: "Chart of every NVIDIA, AMD and Intel desktop card's US launch price by release date.",
    build() {
      return `<p class="lead">How launch prices have moved across ten years of desktop graphics cards. Flagship prices have climbed steadily while the budget end has stayed roughly flat; for what cards actually sell for in 2026, see the <a href="${dir("../launch-price-vs-street-price-2026/")}">price check</a>.</p><div class="section">${timelineChart(2)}</div>`;
    }
  },
  {
    slug: "launch-price-vs-street-price-2026",
    title: "GPU prices in 2026: launch price vs. what cards sell for now",
    short: "How far street prices have moved from launch prices during the 2026 memory shortage.",
    build() {
      const rows = LIST.filter((g) => g.street && g.street.some((r) => r.c === "US")).sort((a, b) => (b.msrp || 0) - (a.msrp || 0));
      const usStreet = (g) => g.street.find((r) => r.c === "US");
      const others = LIST.filter((g) => g.street && g.street.some((r) => r.c !== "US"));
      return `<p class="lead">Memory shortages pushed graphics card prices well above launch prices during 2026. This table compares each card's US launch price with the lowest new-card price reported by a named tracker on the date shown. Snapshots are not live; check a retailer before buying.</p>
        <div class="section">${tableRows(rows, [colModel, colUS,
          { h: "Reported US street price", n: 1, f: (g) => esc(money(usStreet(g).v, "US")) },
          { h: "Change", n: 1, f: (g) => { const c = pct(usStreet(g).v, g.msrp); return c == null ? "—" : `<span class="up">${c > 0 ? "+" : ""}${c}%</span>`; } },
          { h: "Checked", n: 1, f: (g) => { const r = usStreet(g); const src = D.SOURCES[r.src]; return `<span class="sub">${esc(fmtDate(r.date))}${src ? ` · <a href="${esc(src.u)}" rel="noopener" target="_blank">source</a>` : ""}</span>`; } }], 2)}</div>
        ${others.length ? `<div class="section"><h2>Other countries</h2>${tableRows(others.flatMap((g) => g.street.filter((r) => r.c !== "US").map((r) => Object.assign(Object.create(g), { _r: r }))), [colModel,
          { h: "Country", f: (g) => esc((COUNTRIES.find((c) => c.code === g._r.c) || {}).name || g._r.c) },
          { h: "Launch price", n: 1, f: (g) => priceCell(g, g._r.c) },
          { h: "Reported street price", n: 1, f: (g) => esc(money(g._r.v, g._r.c)) + (g._r.note ? `<div class="sub">${esc(g._r.note)}</div>` : "") },
          { h: "Checked", n: 1, f: (g) => `<span class="sub">${esc(fmtDate(g._r.date))}</span>` }], 2)}</div>` : ""}`;
    }
  },
  {
    slug: "graphics-cards-with-16gb-or-more",
    title: "Every current desktop graphics card with 16 GB or more",
    short: "Current NVIDIA, AMD and Intel desktop cards with at least 16 GB of memory, by launch price.",
    build() {
      const rows = LIST.filter((g) => isCurrentDesktop(g) && typeof g.specs.mem === "number" && g.specs.mem >= 16).sort((a, b) => (a.msrp || 1e9) - (b.msrp || 1e9));
      return `<p class="lead">More memory matters for 4K textures, ray tracing and running AI models locally. These are the desktop cards on sale now with 16 GB or more, cheapest launch price first. Cards sold in both 8 GB and 16 GB versions are listed by their 16 GB version.</p><div class="section">${tableRows(rows, [colModel, colMem, colBw, colCores, colPower, colUS, colIN, colUK], 2)}</div>`;
    }
  },
  {
    slug: "graphics-cards-under-400-dollars",
    title: "Current desktop graphics cards that launched under $400",
    short: "Budget and mainstream cards from all three brands, with India and UK launch prices where published.",
    build() {
      const rows = LIST.filter((g) => isCurrentDesktop(g) && g.msrp && g.msrp < 400).sort((a, b) => a.msrp - b.msrp);
      return `<p class="lead">Current desktop cards with a US launch price below $400, cheapest first. Launch prices are the official prices at release; 2026 street prices are often higher (see the <a href="${dir("../launch-price-vs-street-price-2026/")}">price check</a>). For your own budget in your currency, use the price and memory filters in the <a href="${dir("../../")}">database</a>.</p><div class="section">${tableRows(rows, [colModel, colMem, colBw, colCores, colPower, colLaunch, colUS, colIN, colUK], 2)}</div>`;
    }
  },
  {
    slug: "ai-workstation-cards-32gb",
    title: "Workstation and AI cards with 32 GB or more",
    short: "Professional and local-AI cards from NVIDIA, AMD and Intel with at least 32 GB.",
    build() {
      const rows = LIST.filter((g) => g.seg === "pro" && typeof g.specs.mem === "number" && g.specs.mem >= 32 && !["rumored", "roadmap"].includes(g.status)).sort((a, b) => b.specs.mem - a.specs.mem || (b.msrp || 0) - (a.msrp || 0));
      return `<p class="lead">For running large language models locally, memory capacity usually matters more than raw speed. These workstation cards have 32 GB or more. Workstation cards are often sold through system builders without a public list price.</p><div class="section">${tableRows(rows, [colModel, colMem, colBw, colPower, colLaunch, colUS], 2)}</div>`;
    }
  },
  {
    slug: "nvidia-vs-amd-vs-intel-lineups",
    title: "NVIDIA vs. AMD vs. Intel: current desktop lineups side by side",
    short: "Each brand's current desktop cards grouped by launch price band.",
    build() {
      const bands = [[0, 300, "Under $300"], [300, 450, "$300–449"], [450, 650, "$450–649"], [650, 1000, "$650–999"], [1000, 1e9, "$1,000 and up"]];
      const brands = ["NVIDIA", "AMD", "Intel"];
      const cell = (list) => list.length ? list.map((g) => `<a class="model-link" href="../../gpu/${g.id}/${SUF}">${esc(g.name.replace(/^(GeForce|Radeon|Intel) /, ""))}</a> <span class="sub">${esc(money(g.msrp, "US"))} · ${esc(memText(g) || "")}</span>`).join("<br>") : `<span class="dim">—</span>`;
      const rows = bands.map(([lo, hi, label]) => `<tr style="cursor:default"><td><b>${label}</b></td>${brands.map((b) => `<td style="white-space:normal">${cell(LIST.filter((g) => isCurrentDesktop(g) && g.brand === b && g.msrp && g.msrp >= lo && g.msrp < hi).sort((x, y) => x.msrp - y.msrp))}</td>`).join("")}</tr>`).join("");
      return `<p class="lead">Current desktop graphics cards from each brand, grouped by US launch price. Core counts are not comparable across brands; use the linked spec sheets and independent reviews for performance.</p>
        <div class="section"><div class="table-wrap" tabindex="0" role="region" aria-label="Table (scrolls sideways on small screens)"><table class="data"><thead><tr><th>Launch price</th>${brands.map((b) => `<th>${b}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div></div>`;
    }
  }
];

function guidePage(gd) {
  const depth = 2, canonical = `${SITE}/guides/${gd.slug}/`;
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${dir("../../") }">Database</a> / <a href="${dir("../")}">Guides</a></nav>
    <div class="page-head"><p class="eyebrow">Guide</p><h1>${esc(gd.title)}</h1><div class="meta"><span>Updated ${esc(D.updated)}</span><span>Built from the GPU Atlas database</span></div></div>
    ${gd.build()}
    <p class="sub" style="margin-top:16px">Launch prices are official prices at release. Specifications link to each product's spec sheet and its sources.</p>`;
  return layout({ title: `${gd.title} — GPU Atlas`, desc: gd.short, canonical, depth, body, og: null, active: "guides",
    jsonld: { "@context": "https://schema.org", "@type": "Article", headline: gd.title, dateModified: BUILD_DATE, publisher: { "@type": "Organization", name: "GPU Atlas" }, mainEntityOfPage: canonical } });
}

function guidesIndex() {
  const canonical = `${SITE}/guides/`;
  const body = `<div class="page-head"><p class="eyebrow">Guides</p><h1>Buying and comparison guides</h1><p class="lead">Short, factual guides generated from the database. Every number links back to a spec sheet and its sources.</p></div>
    <ul class="guide-list"><li><a href="${dir("../best-gpu-india/")}"><b>Best graphics card for every budget in India</b><span>One pick per budget from ₹40,000 up, at real Indian street prices. Updated monthly.</span></a></li><li><a href="${dir("../gpu-price-ranking/")}"><b>GPU price rankings</b><span>Every GPU ranked from cheapest to most expensive, plus price per GB for AI, workstation cards, AI PCs and Macs.</span></a></li><li><a href="${dir("../price-drops/")}"><b>GPU price tracker for India</b><span>Every current card's lowest price this month, the change since last month, and price alerts.</span></a></li>${GUIDES.map((g) => `<li><a href="${dir(g.slug + "/")}"><b>${esc(g.title)}</b><span>${esc(g.short)}</span></a></li>`).join("")}</ul>`;
  return layout({ title: "GPU buying and comparison guides — GPU Atlas", desc: "Guides built from the GPU Atlas database: launch vs. street prices, 16 GB cards, budget cards, AI workstation cards and brand lineups.", canonical, depth: 1, body, active: "guides" });
}

// ---------- India: best GPU per budget, price tracker, alerts feed ----------
const IN_HIST = D.IN_HISTORY || [];
const IN_NOW = IN_HIST[IN_HIST.length - 1] || null;
const IN_PREV = IN_HIST[IN_HIST.length - 2] || null;
// Who checked the latest India prices: your own shop checks (data/india-prices.csv) or GPUPrix India.
const IN_OWN = !!(IN_NOW && IN_NOW.own);
const IN_BY = IN_OWN ? "GPU Atlas price checks at Indian shops" : "GPUPrix India";
const IN_BY_HTML = IN_OWN ? "GPU Atlas's own checks of Indian shops (every price links to the shop listing)" : `<a href="https://gpuprix.com/india/gpus" rel="noopener" target="_blank">GPUPrix India</a>`;
const inRow = (g) => (g.street || []).find((r) => r.c === "IN");
const inr = (v) => money(v, "IN");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// Prices checked in the last week of a month are published as the next month's edition.
const IN_ED = (() => { if (!IN_NOW) return null; const d = new Date(IN_NOW.checked + "T00:00:00Z"); if (d.getUTCDate() >= 25) d.setUTCMonth(d.getUTCMonth() + 1, 1); return { label: `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`, slug: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}` }; })();
const IN_BUDGETS = [[40000, "Up to ₹40,000"], [50000, "Up to ₹50,000"], [60000, "Up to ₹60,000"], [75000, "Up to ₹75,000"], [100000, "Up to ₹1 lakh"], [125000, "Up to ₹1.25 lakh"], [200000, "Up to ₹2 lakh"], [250000, "Up to ₹2.5 lakh"], [Infinity, "No budget limit"]];
const inPool = LIST.filter((g) => g.seg === "desktop" && g.status === "current" && g.msrp && inRow(g) && !inRow(g).oos);
const inRank = (a, b) => b.msrp - a.msrp || (memNum(b) || 0) - (memNum(a) || 0) || inRow(a).v - inRow(b).v;
const IN_PICKS = IN_BUDGETS.map(([max, label]) => {
  const c = inPool.filter((g) => inRow(g).v <= max).sort(inRank); if (!c.length) return null;
  const pick = c[0]; const alt = c.find((x) => x.brand !== pick.brand && x !== pick) || c[1] || null;
  return { max, label, pick, alt };
}).filter(Boolean);
const useFor = (g) => { const m = memNum(g) || 0; if (g.msrp >= 999) return "4K with ray tracing, big AI models"; if (g.msrp >= 749) return "4K gaming, 1440p high refresh"; if (g.msrp >= 549) return m >= 16 ? "1440p high refresh, entry 4K" : "1440p high refresh"; if (g.msrp >= 349) return m >= 16 ? "1440p gaming, room for new games" : "1440p gaming"; return "1080p gaming"; };
const psuFor = (g) => typeof g.specs.power === "number" ? Math.ceil((g.specs.power + 250) / 50) * 50 : null;
const sn = (g) => shortName(g.name);
const changeTxt = (now, was) => { const c = pct(now, was); return c == null ? "—" : c === 0 ? "No change" : `${c > 0 ? "+" : "−"}${Math.abs(c)}%`; };
// ---------- Deal check: is today's India price a good deal? ----------
// Compares the latest price with (a) the lowest we've tracked and (b) the launch price: the official Indian launch price
// where the maker published one, otherwise the US launch price at the ECB rate plus 18% GST. Both bases are shown.
const FX_IN = D.COUNTRY_PRICES && D.COUNTRY_PRICES.fx && D.COUNTRY_PRICES.fx.perEUR ? D.COUNTRY_PRICES.fx.perEUR.INR / D.COUNTRY_PRICES.fx.perEUR.USD : null;
const snapId = (s) => s.month && /^\d{4}-\d{2}$/.test(s.month) && IN_HIST.filter((x) => x.month === s.month).length === 1 ? s.month : `p-${s.checked}`;
function launchIn(g) {
  // Skip the official Indian price when it is for a different memory version than the one tracked (its note says so).
  const off = /version/i.test(g.regionNote || "") ? null : priceIn(g, "IN"); if (off != null) return { v: off, basis: `official India launch price ${inr(off)}` };
  if (g.msrp && FX_IN) { const v = Math.round((g.msrp * FX_IN * 1.18) / 100) * 100; return { v, basis: `US launch price $${g.msrp} at today's rate plus 18% GST (${inr(v)})` }; }
  return null;
}
function dealInfo(g) {
  const r = inRow(g); if (!r) return null;
  const hist = IN_HIST.filter((s) => s.prices[g.id]).map((s) => ({ d: s.checked, v: s.prices[g.id].v }));
  const low = Math.min(...hist.map((h) => h.v)), was = IN_PREV && IN_PREV.prices[g.id] ? IN_PREV.prices[g.id].v : null;
  const L = launchIn(g), vsL = L ? pct(r.v, L.v) : null;
  let k, t;
  if (r.oos) { k = "oos"; t = "Out of stock at this price"; }
  else if (hist.length > 1 && r.v <= low && hist.some((h) => h.v > r.v)) { k = "low"; t = "Lowest price we've tracked"; }
  else if (vsL != null && vsL <= 10) { k = "good"; t = "Close to launch price"; }
  else if (vsL != null && vsL <= 30) { k = "ok"; t = "Above launch price"; }
  else if (vsL != null) { k = "high"; t = "Far above launch price"; }
  else { k = "none"; t = "No launch price to compare"; }
  return { r, hist, low, was, L, vsL, k, t };
}
const DEAL_ICON = { low: "▼", good: "✓", ok: "•", high: "!", oos: "×", none: "–" };
const dealPill = (d) => `<span class="deal deal-${d.k}"><span aria-hidden="true">${DEAL_ICON[d.k]}</span> ${esc(d.t)}</span>`;
const TRACKED = () => Object.keys(IN_NOW ? IN_NOW.prices : {}).map((id) => BY_ID[id]).filter((g) => g && inRow(g));
// One table used on the homepage feed data and the tracker page.
function trackerTable(p, label) {
  const link = (g) => `${p}gpu/${g.id}/${SUF}`;
  const rows = TRACKED().map((g) => [g, dealInfo(g)]).sort((a, b) => a[1].r.v - b[1].r.v);
  return `<div class="table-wrap" tabindex="0" role="region" aria-label="${esc(label)} (scrolls sideways on small screens)"><table class="data tracker"><thead><tr><th>Card</th><th>Lowest price now</th><th>Since last check</th><th>Vs launch price</th><th>Lowest tracked</th><th>Deal check</th><th><span class="sr-only">Watch</span></th></tr></thead><tbody>${rows.map(([g, d]) => {
    const c = d.was != null ? pct(d.r.v, d.was) : null, src = D.SOURCES[d.r.src];
    return `<tr><td><a class="model-link" href="${link(g)}">${esc(g.name)}</a><div class="sub">${esc(memText(g) || "")}${d.r.note ? `. ${esc(d.r.note)}` : ""}</div></td>
      <td class="num"><b>${esc(inr(d.r.v))}</b><div class="sub">${esc(fmtDate(d.r.date))}${src ? ` · <a href="${esc(src.u)}" rel="noopener" target="_blank">source</a>` : ""}</div></td>
      <td class="num">${c == null ? `<span class="dim">New</span>` : c === 0 ? "No change" : `<span class="${c < 0 ? "down" : "up"}">${c < 0 ? "▼ " : "▲ "}${esc(changeTxt(d.r.v, d.was))}</span><div class="sub">was ${esc(inr(d.was))}</div>`}</td>
      <td class="num">${d.vsL == null ? `<span class="dim">—</span>` : `${d.vsL > 0 ? "+" : ""}${d.vsL}%<div class="sub" title="${esc(d.L.basis)}">vs ${esc(inr(d.L.v))}</div>`}</td>
      <td class="num">${esc(inr(d.low))}</td>
      <td>${dealPill(d)}</td>
      <td>${d.r.oos ? "" : `<button class="btn sm watch-btn" type="button" data-id="${esc(g.id)}" data-v="${d.r.v}" aria-pressed="false">Watch</button>`}</td></tr>`;
  }).join("")}</tbody></table></div>`;
}
// Watch buttons anywhere on a page (prices kept in this browser only).
const WATCH_JS = `<script>(function(){var K="gpuatlas:watch",get=function(){try{return JSON.parse(localStorage.getItem(K)||"{}")}catch(e){return{}}},put=function(o){try{localStorage.setItem(K,JSON.stringify(o))}catch(e){}};
  var bs=document.querySelectorAll(".watch-btn");function show(){var o=get();bs.forEach(function(b){var on=!!o[b.getAttribute("data-id")];b.setAttribute("aria-pressed",on);b.textContent=on?"Watching":"Watch";});}
  bs.forEach(function(b){b.addEventListener("click",function(){var o=get(),id=b.getAttribute("data-id");if(o[id])delete o[id];else o[id]={v:+b.getAttribute("data-v"),d:new Date().toISOString().slice(0,10)};put(o);show();});});show();})();</script>`;
const BEST_URL = `${SITE}/best-gpu-india/`, DROPS_URL = `${SITE}/price-drops/`, FEED_URL = `${SITE}/price-drops/feed.xml`;
const SHARE_FILE = IN_ED ? `best-gpu-india-${IN_ED.slug}.png` : null;

function bestIndiaPage() {
  const depth = 1, p = up(depth);
  const link = (g) => `${p}gpu/${g.id}/${SUF}`;
  const shareText = `Best graphics card for every budget in India (${IN_ED.label}), at real street prices:`;
  const rows = IN_PICKS.map((x) => { const r = inRow(x.pick); return `<tr>
      <td><b>${esc(x.label)}</b></td>
      <td><a class="model-link" href="${link(x.pick)}">${esc(x.pick.name)}</a><div class="sub">${esc(memText(x.pick) || "")} · ${esc(useFor(x.pick))}${psuFor(x.pick) ? ` · ${psuFor(x.pick)} W supply` : ""}</div>${r.note ? `<div class="sub">${esc(r.note)}</div>` : ""}
      ${x.alt ? `<div class="alt">Also consider <a href="${link(x.alt)}">${esc(sn(x.alt))}</a> · ${esc(inr(inRow(x.alt).v))}</div>` : ""}</td>
      <td class="num">${esc(inr(r.v))}</td></tr>`; }).join("");
  const all = LIST.filter((g) => inRow(g)).sort((a, b) => inRow(a).v - inRow(b).v);
  const priceRows = all.map((g) => { const r = inRow(g), lp = priceIn(g, "IN"), src = D.SOURCES[r.src]; return `<tr><td><a class="model-link" href="${link(g)}">${esc(g.name)}</a>${r.note ? `<div class="sub">${esc(r.note)}</div>` : ""}</td><td class="num">${esc(inr(r.v))}</td><td class="num">${lp ? esc(inr(lp)) : `<span class="dim">Not published</span>`}</td><td class="num">${lp ? `<span class="up">${esc(changeTxt(r.v, lp))}</span>` : "—"}</td><td><span class="sub">${esc(fmtDate(r.date))}${src ? ` · <a href="${esc(src.u)}" rel="noopener" target="_blank">source</a>` : ""}</span></td></tr>`; }).join("");
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${dir(p) || "./"}">Database</a> / <a href="${dir(p + "guides/")}">Guides</a></nav>
    <div class="page-head"><p class="eyebrow">${esc(IN_ED.label)} edition</p><h1>Best graphics card for every budget in India</h1>
      <p class="lead">One pick for each budget, chosen from current cards at the prices Indian shops are actually charging, not launch prices. Updated every month.</p>
      <div class="meta"><span>Prices checked ${esc(fmtDate(IN_NOW.checked))}</span><span>${inPool.length} cards compared</span><a href="${dir(p + "price-drops/")}">Price tracker &amp; alerts</a><a href="${dir(p + "gpu-price-ranking/")}">Price rankings</a></div></div>
    <div class="best-layout">
      <div class="table-wrap" tabindex="0" role="region" aria-label="Table (scrolls sideways on small screens)"><table class="data best"><thead><tr><th>Budget</th><th>Best pick</th><th>Price today</th></tr></thead><tbody>${rows}</tbody></table></div>
      <figure class="share-card"><img src="${SHARE_FILE}" width="540" height="675" alt="Best GPU for every budget in India, ${esc(IN_ED.label)}: ${esc(IN_PICKS.map((x) => `${x.label}, ${sn(x.pick)} at ${inr(inRow(x.pick).v)}`).join("; "))}" loading="lazy">
        <figcaption><a class="btn primary" href="${SHARE_FILE}" download>Download image</a>
          <a class="btn" href="https://wa.me/?text=${encodeURIComponent(shareText + " " + BEST_URL)}" target="_blank" rel="noopener">Share on WhatsApp</a>
          <a class="btn" href="https://x.com/intent/post?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(BEST_URL)}" target="_blank" rel="noopener">Post on X</a></figcaption></figure>
    </div>
    <div class="section finder-method"><h2>How we pick</h2><ul class="facts">
      <li><b>Real prices.</b> Each price is the lowest new-card listing found by ${IN_BY} on the date shown, including GST. Cards that were out of stock at their lowest price are left out.</li>
      <li><b>The highest tier you can afford.</b> We rank cards by their US launch price, which is how NVIDIA, AMD and Intel position them against each other. A higher tier means a faster card within its generation.</li>
      <li><b>Memory breaks ties.</b> Between two cards of the same tier, the one with more video memory wins, because it will handle new games for longer.</li>
      <li><b>Check reviews before you buy.</b> GPU Atlas doesn't copy benchmark results. Every card's page links to independent reviews.</li></ul>
      <p class="sub">Not sure which budget is right? The <a href="${dir(p + "gpu-finder/")}">GPU finder</a> asks what you play and suggests a card, with Indian street prices switched on.</p></div>
    <div class="section"><h2>Every card's price in India today</h2><p class="sub">Street price against NVIDIA's official India launch price, where one was published. Memory shortages pushed prices far above launch prices during 2026.</p>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Table (scrolls sideways on small screens)"><table class="data"><thead><tr><th>Card</th><th>Street price</th><th>India launch price</th><th>Change</th><th>Checked</th></tr></thead><tbody>${priceRows}</tbody></table></div></div>
    <div class="section callout-plain"><h2>Get next month's prices</h2><p>We update this page at the start of every month. <a href="${dir(p + "price-drops/")}">Follow the price tracker</a> to get the new prices by ${D.NEWSLETTER ? "email or " : ""}RSS, or watch a specific card from its page.</p></div>`;
  return layout({ title: `Best graphics card for every budget in India (${IN_ED.label}) — GPU Atlas`, desc: `The best GPU at every budget from ₹40,000 to no limit, picked from current NVIDIA, AMD and Intel cards at real Indian street prices checked ${fmtDate(IN_NOW.checked)}.`, canonical: BEST_URL, depth, body, og: hasOg("best-gpu-india") ? "best-gpu-india" : null, active: "guides",
    jsonld: [{ "@context": "https://schema.org", "@type": "Article", headline: `Best graphics card for every budget in India (${IN_ED.label})`, dateModified: IN_NOW.checked, image: `${BEST_URL}${SHARE_FILE}`, publisher: { "@type": "Organization", name: "GPU Atlas" }, mainEntityOfPage: BEST_URL },
      { "@context": "https://schema.org", "@type": "ItemList", itemListElement: IN_PICKS.map((x, i) => ({ "@type": "ListItem", position: i + 1, name: `${x.label}: ${x.pick.name}`, url: gpuUrl(x.pick.id) })) }] });
}

function snapshotRows(snap, prev) {
  return Object.entries(snap.prices).map(([id, r]) => ({ g: BY_ID[id], r, was: prev && prev.prices[id] ? prev.prices[id].v : null })).filter((x) => x.g).sort((a, b) => a.r.v - b.r.v);
}
function snapshotSummary(snap, prev) {
  if (!prev) return `First snapshot: ${Object.keys(snap.prices).length} cards tracked`;
  const rows = snapshotRows(snap, prev).filter((x) => x.was != null);
  const down = rows.filter((x) => x.r.v < x.was).length, up_ = rows.filter((x) => x.r.v > x.was).length;
  if (!down && !up_) return "No price changes since the last check";
  return `${down} card${down === 1 ? "" : "s"} cheaper, ${up_} pricier`;
}

function priceDropsPage() {
  const depth = 1, p = up(depth);
  const link = (g) => `${p}gpu/${g.id}/${SUF}`;
  const rows = snapshotRows(IN_NOW, IN_PREV);
  const history = IN_HIST.length > 1 ? (() => { const months = IN_HIST.slice(-8); const ids = Object.keys(IN_NOW.prices).filter((id) => BY_ID[id]);
    return `<div class="section"><h2>Price history</h2><div class="table-wrap" tabindex="0" role="region" aria-label="Table (scrolls sideways on small screens)"><table class="data"><thead><tr><th>Card</th>${months.map((m) => `<th id="${snapId(m)}">${esc(fmtDate(m.checked))}</th>`).join("")}</tr></thead><tbody>${ids.map((id) => `<tr><td><a class="model-link" href="${link(BY_ID[id])}">${esc(BY_ID[id].name)}</a></td>${months.map((m) => `<td class="num">${m.prices[id] ? esc(inr(m.prices[id].v)) : "—"}</td>`).join("")}</tr>`).join("")}</tbody></table></div></div>`; })() : "";
  const watchData = Object.fromEntries(rows.map((x) => [x.g.id, [x.g.name, x.r.v, link(x.g)]]));
  const form = D.NEWSLETTER ? `<form class="alert-form" action="https://buttondown.com/api/emails/embed-subscribe/${esc(D.NEWSLETTER)}" method="post" target="_blank">
      <label for="amail">Email address</label><div class="alert-row"><input id="amail" type="email" name="email" required autocomplete="email" placeholder="you@example.com"><button class="btn primary" type="submit">Email me new prices</button></div>
      <p class="sub">One email a week when the new prices are out. Unsubscribe from any email.</p></form>` : "";
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${dir(p) || "./"}">Database</a> / <a href="${dir(p + "guides/")}">Guides</a></nav>
    <div class="page-head"><h1>GPU price tracker for India</h1>
      <p class="lead">The lowest new price for every popular graphics card in Indian shops, checked every week. Each card gets a deal check: is today's price the lowest we've seen, and how far is it above launch price?</p>
      <div class="meta"><span id="${snapId(IN_NOW)}">Last checked ${esc(fmtDate(IN_NOW.checked))}</span><span>${esc(snapshotSummary(IN_NOW, IN_PREV))}</span><a href="${dir(p + "best-gpu-india/")}">Best GPU for each budget</a><a href="${dir(p + "india-vs-world/")}">India vs world</a><a href="${dir(p + "gpu-price-ranking/")}">Price rankings</a></div></div>
    <div class="section"><h2>Prices now</h2>${trackerTable(p, "Price tracker")}
      <p class="sub" style="margin-top:8px">Prices are the lowest new-card listing found by ${IN_BY_HTML}, including GST, on the date shown. Used, refurbished and imported listings are left out. Prices change daily; check the shop before you buy.</p>
      <details class="how"><summary>How the deal check works</summary><ul class="facts">
        <li><b>▼ Lowest price we've tracked:</b> cheaper than at any earlier check.</li>
        <li><b>✓ Close to launch price:</b> no more than 10% above launch price.</li>
        <li><b>• Above launch price:</b> 11% to 30% above.</li>
        <li><b>! Far above launch price:</b> more than 30% above. Prices for many cards rose during the 2026 memory shortage, so waiting may pay off.</li>
        <li><b>Launch price</b> is the official Indian launch price where the maker published one (NVIDIA cards), otherwise the US launch price at the ECB exchange rate plus 18% GST. Hover over or tap the figure to see which.</li></ul></details></div>
    <div class="section alerts"><h2>Get price alerts</h2>
      ${form}
      <div class="alert-ways">
        <div><b>Watch a card.</b> Choose <i>Watch</i> in the table above, or on any card's page. Next time you visit, it shows how much the price moved since you started watching. Watched cards stay in this browser only.</div>
        <div><b>Follow by RSS.</b> Add <a href="feed.xml">the price feed</a> to Feedly, Inoreader or any feed reader to get each week's prices as soon as they're published.</div>
      </div>
      <div id="watchlist" class="watchlist" hidden><h3>Cards you're watching</h3><div id="wl"></div></div></div>

    ${history}
    <script>(function(){var P=${JSON.stringify(watchData).replace(/</g, "\\u003c")},w={};try{w=JSON.parse(localStorage.getItem("gpuatlas:watch")||"{}")}catch(e){}
      var ids=Object.keys(w).filter(function(id){return P[id];});if(!ids.length)return;
      var f=function(v){return"₹"+Math.round(v).toLocaleString("en-IN");};
      document.getElementById("wl").innerHTML=ids.map(function(id){var p=P[id],was=w[id].v,c=Math.round((p[1]-was)/was*100);
        return'<div class="wl-row"><a href="'+p[2]+'">'+p[0]+'</a><span class="num">'+f(p[1])+'</span><span class="sub">'+(c===0?"Same as when you started watching":(c<0?"Down ":"Up ")+Math.abs(c)+"% from "+f(was))+'</span></div>';}).join("");
      document.getElementById("watchlist").hidden=false;})();</script>${WATCH_JS}`;
  return layout({ title: `GPU price tracker for India: RTX 50, RX 9000 & Arc prices (${fmtDate(IN_NOW.checked)}) — GPU Atlas`, desc: `Lowest Indian street price for every current NVIDIA, AMD and Intel graphics card, checked weekly, with a deal check and price alerts by RSS${D.NEWSLETTER ? " and email" : ""}.`, canonical: DROPS_URL, depth, body, og: hasOg("best-gpu-india") ? "best-gpu-india" : null, active: "prices" })
    .replace("</head>", `  <link rel="alternate" type="application/rss+xml" title="GPU Atlas: India GPU prices" href="${FEED_URL}">\n</head>`);
}

function priceFeed() {
  const items = IN_HIST.map((snap, i) => ({ snap, prev: IN_HIST[i - 1] || null })).reverse().map(({ snap, prev }) => {
    const rows = snapshotRows(snap, prev);
    const html = `<p>Lowest new-card prices in India, checked ${fmtDate(snap.checked)}.</p><ul>${rows.map((x) => `<li><a href="${gpuUrl(x.g.id)}">${esc(x.g.name)}</a>: ${esc(inr(x.r.v))}${x.was != null ? ` (${esc(changeTxt(x.r.v, x.was))} from ${esc(inr(x.was))})` : ""}</li>`).join("")}</ul><p><a href="${BEST_URL}">Best graphics card for every budget</a> · <a href="${DROPS_URL}">Full price tracker</a></p>`;
    return `  <item>\n    <title>${xml(`India GPU prices, ${fmtDate(snap.checked)}: ${snapshotSummary(snap, prev)}`)}</title>\n    <link>${DROPS_URL}#${snapId(snap)}</link>\n    <guid isPermaLink="false">gpuatlas-in-prices-${snap.month || snap.checked}</guid>\n    <pubDate>${new Date(snap.checked + "T06:00:00Z").toUTCString()}</pubDate>\n    <description>${xml(html)}</description>\n  </item>`;
  }).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n<channel>\n  <title>GPU Atlas: India GPU prices</title>\n  <link>${DROPS_URL}</link>\n  <atom:link href="${FEED_URL}" rel="self" type="application/rss+xml"/>\n  <description>Monthly lowest street prices for current graphics cards in India.</description>\n  <language>en-in</language>\n${items}\n</channel>\n</rss>\n`;
}

function shareSvg() {
  const W = 1080, H = 1350, top = 316, rowH = 104, x0 = 60, w = W - 120;
  const rows = IN_PICKS.map((x, i) => { const y = top + i * rowH, r = inRow(x.pick);
    return `<rect x="${x0}" y="${y}" width="${w}" height="${rowH - 12}" rx="14" fill="#ffffff" stroke="#e3e5e1"/>
    <text x="${x0 + 28}" y="${y + 36}" font-family="Inter" font-weight="600" font-size="23" fill="#5a6180">${xml(x.label)}</text>
    <text x="${x0 + 28}" y="${y + 72}" font-family="Inter" font-weight="700" font-size="32" fill="#1b2140">${xml(x.pick.name)}</text>
    <text x="${x0 + w - 28}" y="${y + 48}" text-anchor="end" font-family="Inter" font-weight="700" font-size="34" fill="#1d3fb8">${xml(inr(r.v))}</text>
    <text x="${x0 + w - 28}" y="${y + 76}" text-anchor="end" font-family="Inter" font-size="20" fill="#77726b">${xml(`${memText(x.pick) || ""} · ${useFor(x.pick).split(",")[0]}`)}</text>`; }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#f3f4f7"/><rect width="${W}" height="12" fill="#1d3fb8"/>
  <image x="${x0}" y="58" width="326" height="60" href="${LOGO_URI}"/>
  <text x="${x0}" y="196" font-family="Inter" font-weight="700" font-size="58" fill="#1b2140">Best GPU for every budget</text>
  <text x="${x0}" y="258" font-family="Inter" font-weight="600" font-size="38" fill="#1d3fb8">India · ${xml(IN_ED.label)} · real street prices</text>
  ${rows}
  <text x="${x0}" y="${H - 34}" font-family="Inter" font-size="22" fill="#5a6180">Lowest new-card prices incl. GST, checked ${xml(fmtDate(IN_NOW.checked))} (${xml(IN_BY)}).</text>
  <text x="${W - x0}" y="${H - 34}" text-anchor="end" font-family="Inter" font-weight="700" font-size="24" fill="#1b2140">gpuatlas.in</text>
</svg>`;
}
function bestOgSvg() {
  const pick = (max) => IN_PICKS.find((x) => x.max === max);
  const hl = [pick(60000), pick(100000), pick(200000)].filter(Boolean);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#f3f4f7"/><rect width="1200" height="12" fill="#1d3fb8"/>
  <image x="80" y="60" width="326" height="60" href="${LOGO_URI}"/>
  <text x="80" y="200" font-family="Inter" font-weight="700" font-size="56" fill="#1b2140">Best GPU for every budget in India</text>
  <text x="80" y="256" font-family="Inter" font-weight="600" font-size="32" fill="#1d3fb8">${xml(IN_ED.label)} · real street prices</text>
  ${hl.map((x, i) => `<rect x="${80 + i * 352}" y="310" width="328" height="200" rx="16" fill="#fff" stroke="#e3e5e1"/>
  <text x="${104 + i * 352}" y="356" font-family="Inter" font-weight="600" font-size="24" fill="#5a6180">${xml(x.label)}</text>
  <text x="${104 + i * 352}" y="410" font-family="Inter" font-weight="700" font-size="32" fill="#1b2140">${xml(sn(x.pick))}</text>
  <text x="${104 + i * 352}" y="470" font-family="Inter" font-weight="700" font-size="36" fill="#1d3fb8">${xml(inr(inRow(x.pick).v))}</text>`).join("")}
  <text x="80" y="580" font-family="Inter" font-size="24" fill="#5a6180">Prices checked ${xml(fmtDate(IN_NOW.checked))} · gpuatlas.in/best-gpu-india</text>
</svg>`;
}

// ---------- GPU price rankings ----------
const usd = (v) => money(v, "US");
const RANK_JS = '<script>document.querySelectorAll(".rank-wrap").forEach(function(w){var ol=w.querySelector("ol"),num=function(){[].forEach.call(ol.children,function(li,i){li.querySelector(".rk-n").textContent=i+1;});};\n      var order=function(dir){var li=[].slice.call(ol.children).sort(function(a,b){return (dir==="asc"?1:-1)*(a.getAttribute("data-v")-b.getAttribute("data-v"));});li.forEach(function(x){ol.appendChild(x);});num();\n        w.querySelectorAll(".rank-sort button").forEach(function(b){b.setAttribute("aria-pressed",b.getAttribute("data-dir")===dir);});};\n      w.querySelectorAll(".rank-sort button").forEach(function(b){b.addEventListener("click",function(){order(b.getAttribute("data-dir"));});});order(ol.getAttribute("data-dir"));});</script>';
function rankList(id, rows, opts = {}) {
  // rows: [{name, href, sub, v, show, note}] ; v drives order and bar length (linear, honest scale)
  const max = Math.max(...rows.map((r) => r.v));
  const items = rows.map((r) => `<li data-v="${r.sortv != null ? r.sortv : r.v}"><span class="rk-n"></span><div class="rk-main"><div class="rk-top">${r.href ? `<a href="${r.href}">${esc(r.name)}</a>` : `<b>${esc(r.name)}</b>`}<b class="rk-v">${esc(r.show)}</b></div><div class="rk-bar" aria-hidden="true"><span style="width:${Math.max(1.5, (r.v / max) * 100).toFixed(1)}%"></span></div>${r.sub ? `<span class="sub">${r.sub}</span>` : ""}</div></li>`).join("");
  const asc = opts.asc !== false;
  return `<div class="rank-wrap" id="${id}">${opts.sort === false ? "" : `<div class="rank-sort" role="group" aria-label="Order"><button type="button" class="seg-btn" data-dir="asc" aria-pressed="${asc}">${esc(opts.ascLabel || "Cheapest first")}</button><button type="button" class="seg-btn" data-dir="desc" aria-pressed="${!asc}">${esc(opts.descLabel || "Most expensive first")}</button></div>`}<ol class="rank" data-dir="${asc ? "asc" : "desc"}">${items}</ol></div>`;
}
function rankingPage() {
  const depth = 1, p = up(depth);
  const link = (g) => `${p}gpu/${g.id}/${SUF}`;
  const src = (k) => D.SOURCES[k] ? `<a href="${esc(D.SOURCES[k].u)}" target="_blank" rel="noopener">source</a>` : "";
  const by = (f) => (a, b) => f(a) - f(b);
  // 1. Gaming cards, India street
  const inCards = LIST.filter((g) => g.seg === "desktop" && inRow(g) && !inRow(g).oos).sort(by((g) => inRow(g).v));
  const gIN = rankList("r-in", inCards.map((g) => ({ name: g.name, href: link(g), v: inRow(g).v, show: inr(inRow(g).v), sub: `${esc(memText(g) || "")} · lowest new-card price, ${esc(fmtDate(inRow(g).date))}${(inRow(g).note || "").replace(/^\d+ GB\.\s*/, "") ? ` · ${esc(inRow(g).note.replace(/^\d+ GB\.\s*/, ""))}` : ""}` })));
  // 2. Gaming cards, US launch
  const usCards = LIST.filter((g) => g.seg === "desktop" && g.status === "current" && g.msrp).sort(by((g) => g.msrp));
  const gUS = rankList("r-us", usCards.map((g) => ({ name: g.name, href: link(g), v: g.msrp, show: usd(g.msrp), sub: `${esc(memText(g) || "")} · official launch price, ${esc(fmtDate(g.launch))}` })));
  // 3. Workstation
  const LP = D.LIST_PRICES || {};
  const wsPrice = (g) => LP[g.id] ? LP[g.id].v : g.msrp;
  const ws = LIST.filter((g) => g.seg === "pro" && ["current", "previous"].includes(g.status) && wsPrice(g)).sort(by(wsPrice));
  const gWS = rankList("r-ws", ws.map((g) => { const l = LP[g.id]; return { name: g.name, href: link(g), v: wsPrice(g), show: usd(wsPrice(g)), sub: `${esc(memText(g) || "")} · ${l ? `${esc(l.kind)}, ${esc(fmtDate(l.d))} (${src(l.src)})${l.was ? ` · launched at ${esc(usd(l.was))} (${src(l.wasSrc)})` : ""}` : `official launch price${g.status === "previous" ? " · previous generation" : ""}`}` }; }));
  // 4. AI PCs and systems
  const SP = D.SYSTEM_PRICES || [];
  const sysUS = SP.filter((x) => x.US).sort(by((x) => x.US)), sysIN = SP.filter((x) => x.IN).sort(by((x) => x.IN));
  const sysRow = (x, cur) => ({ name: x.name, href: BY_ID[x.id] ? link(BY_ID[x.id]) : null, v: x[cur], show: cur === "US" ? usd(x.US) : inr(x.IN), sub: `${x.mem ? `${x.mem} GB unified memory · ` : ""}${esc(x.kind)}${x.src ? ` (${src(x.src)}${x.src2 ? `, ${src(x.src2)}` : ""})` : ""}` });
  const gSysUS = rankList("r-sys-us", sysUS.map((x) => sysRow(x, "US"))), gSysIN = rankList("r-sys-in", sysIN.map((x) => sysRow(x, "IN")));
  // 5. AI value: price per GB
  const aiIN = [...inCards.map((g) => ({ name: g.name, href: link(g), mem: memNum(g), price: inRow(g).v, kind: "card" })), ...sysIN.filter((x) => x.mem).map((x) => ({ name: x.name, href: BY_ID[x.id] ? link(BY_ID[x.id]) : null, mem: Math.floor(x.mem * 0.75), full: x.mem, price: x.IN, kind: "mac" }))].filter((x) => x.mem).map((x) => ({ ...x, v: Math.round(x.price / x.mem) })).sort(by((x) => x.v));
  const aiUS = [...usCards.map((g) => ({ name: g.name, href: link(g), mem: memNum(g), price: g.msrp })), ...ws.filter((g) => g.status === "current").map((g) => ({ name: g.name, href: link(g), mem: memNum(g), price: wsPrice(g) })), ...sysUS.filter((x) => x.mem).map((x) => ({ name: x.name, href: BY_ID[x.id] ? link(BY_ID[x.id]) : null, mem: /Mac/.test(x.name) ? Math.floor(x.mem * 0.75) : x.mem, full: x.mem, price: x.US, mac: /Mac/.test(x.name) }))].filter((x) => x.mem).map((x) => ({ ...x, v: Math.round(x.price / x.mem) })).sort(by((x) => x.v));
  const gAiIN = rankList("r-ai-in", aiIN.map((x) => ({ name: x.name, href: x.href, v: x.v, show: `${inr(x.v)}/GB`, sub: `${inr(x.price)} for ${x.full ? `${x.full} GB (about ${x.mem} GB usable by the GPU)` : `${x.mem} GB`}` })), { ascLabel: "Best value first", descLabel: "Worst value first" });
  const gAiUS = rankList("r-ai-us", aiUS.map((x) => ({ name: x.name, href: x.href, v: x.v, show: `${usd(x.v)}/GB`, sub: `${usd(x.price)} for ${x.full && x.mac ? `${x.full} GB (about ${x.mem} GB usable by the GPU)` : `${x.mem} GB`}` })), { ascLabel: "Best value first", descLabel: "Worst value first" });
  // 6. Data centre: no public prices → memory
  const dc = LIST.filter((g) => g.seg === "datacenter" && ["current", "announced"].includes(g.status) && memNum(g)).sort(by(memNum));
  const gDC = rankList("r-dc", dc.map((g) => ({ name: g.name, href: link(g), v: memNum(g), show: `${memNum(g)} GB`, sub: `${esc(g.specs.memType || "")}${g.specs.bw ? ` · ${fmtBw(g.specs.bw)}` : ""} · ${esc(D.STATUS[g.status] || g.status)}` })), { ascLabel: "Least memory first", descLabel: "Most memory first", asc: false });
  // 7. Laptops: no separate prices → memory, then cores
  const lapGen = (g) => ({ "RTX 50": 5, "RTX 40": 4, "RTX 30": 3, "RTX 20": 2, "RX 7000M": 3.5 }[g.series] || 0);
  const lapScore = (g) => (memNum(g) || 0) * 1e6 + lapGen(g) * 1e5 + (g.specs.cuda || g.specs.sp || 0);
  const lap = LIST.filter((g) => g.seg === "laptop" && ["current", "previous"].includes(g.status) && typeof g.specs.mem === "number").sort(by(lapScore));
  const gLap = rankList("r-lap", lap.map((g) => ({ name: g.name, href: link(g), v: memNum(g), sortv: lapScore(g), show: `${memNum(g)} GB`, sub: `${g.specs.cuda ? `${fmtInt(g.specs.cuda)} CUDA cores` : g.specs.sp ? `${fmtInt(g.specs.sp)} stream processors` : ""}${g.specs.powerRange ? ` · ${esc(g.specs.powerRange)}` : ""} · <a href="${link(g)}#where-to-buy">find laptops</a>` })), { ascLabel: "Least memory first", descLabel: "Most memory first", asc: false });
  // 8. Edge
  const edge = LIST.filter((g) => g.seg === "edge" && g.msrp && g.status === "current").sort(by((g) => g.msrp));
  const gEdge = edge.length ? rankList("r-edge", edge.map((g) => ({ name: g.name, href: link(g), v: g.msrp, show: usd(g.msrp), sub: `${esc(memText(g) || "")} · launch price` }))) : "";
  const cheapest = inCards[0], dearest = inCards[inCards.length - 1], bestAi = aiIN[0];
  const sec = (id, h, lead, inner) => `<section class="section rank-sec" id="${id}"><h2>${h}</h2>${lead ? `<p class="sub">${lead}</p>` : ""}${inner}</section>`;
  const toc = [["../gpu-prices-by-country/", "By country"], ["gaming", "Gaming cards"], ["ai-value", "Best value for AI"], ["workstation", "Workstation"], ["ai-pcs", "AI PCs & Macs"], ["laptops", "Laptop GPUs"], ["data-center", "Data center"], ["edge", "Edge"]].filter(([id]) => id !== "edge" || gEdge);
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${dir(p) || "./"}">Database</a> / <a href="${dir(p + "price-drops/")}">Prices</a></nav>
    <div class="page-head"><p class="eyebrow">Rankings</p><h1>GPU price rankings: cheapest to most expensive</h1>
      <p class="lead">Gaming cards, workstation cards, AI PCs, Macs, laptop GPUs and data-center chips, ranked by price. Every figure is dated and linked to where it came from.</p>
      <div class="meta"><span>India prices checked ${esc(fmtDate(IN_NOW.checked))}</span><span>Updated ${esc(D.updated)}</span></div></div>
    <div class="rank-facts">
      ${cheapest ? `<a class="vs-card" href="${link(cheapest)}"><span class="vs-budget">Cheapest card in India today</span><b>${esc(cheapest.name)}</b><span class="vs-price">${esc(inr(inRow(cheapest).v))}</span></a>` : ""}
      ${dearest ? `<a class="vs-card" href="${link(dearest)}"><span class="vs-budget">Most expensive card in India today</span><b>${esc(dearest.name)}</b><span class="vs-price">${esc(inr(inRow(dearest).v))}</span></a>` : ""}
      ${bestAi ? `<a class="vs-card" href="${bestAi.href || "#ai-value"}"><span class="vs-budget">Cheapest GPU memory for AI in India</span><b>${esc(bestAi.name)}</b><span class="vs-price">${esc(inr(bestAi.v))}/GB</span></a>` : ""}
    </div>
    <nav class="rank-toc" aria-label="Categories">${toc.map(([id, l]) => `<a href="${id.startsWith("../") ? dir(p + id.slice(3)) : "#" + id}">${l}</a>`).join("")}</nav>
    ${sec("gaming", "Gaming graphics cards", "", `<h3>In India: today's lowest street price</h3><p class="sub">Lowest new-card listing found by ${IN_BY}, including GST. Updated every month on the <a href="${dir(p + "price-drops/")}">price tracker</a>.</p>${gIN}<h3>Official US launch price</h3><p class="sub">What NVIDIA, AMD and Intel announced at launch. Street prices in 2026 are often much higher.</p>${gUS}`)}
    ${sec("ai-value", "Best value for local AI: price per GB of memory", "For running AI models, memory size matters most. This divides each price by its graphics memory. Macs count about 75% of their unified memory, the share macOS lets the GPU use by default. It's a value measure, not a speed ranking: check the <a href=\"" + dir(p + "ai-checker/") + "\">AI checker</a> for what fits.", `<h3>In India</h3>${gAiIN}<h3>In the US</h3>${gAiUS}`)}
    ${sec("workstation", "Workstation cards", "NVIDIA doesn't publish prices for most RTX PRO cards, so these are NVIDIA's own store price or dated retail listings, labelled on each row. Official launch prices are used where they exist.", gWS)}
    ${sec("ai-pcs", "AI PCs and Macs", "Complete systems with large unified memory for running AI models. Starting prices, which go up with more memory and storage.", `<h3>US prices</h3>${gSysUS}<h3>India prices</h3>${gSysIN}`)}
    ${sec("laptops", "Laptop GPUs by memory", "Laptop GPUs aren't sold on their own, so they have no price. They're ranked by graphics memory, then newer generation, then core count. That isn't a speed ranking: a laptop's power limit matters as much. Laptop prices depend on the whole machine; each GPU's page links to Indian, US and UK shops.", gLap)}
    ${sec("data-center", "Data-center GPUs by memory", "NVIDIA, AMD and Intel don't publish prices for data-center GPUs; they're sold through server makers and cloud providers under private agreements. So this ranks them by memory instead.", gDC)}
    ${gEdge ? sec("edge", "Edge and robotics modules", "", gEdge) : ""}
    <div class="section finder-method"><h2>About these rankings</h2><ul class="facts">
      <li><b>Every price is dated and sourced.</b> Official launch prices come from NVIDIA, AMD, Intel and Apple. Street and listed prices link to the page they came from. We never estimate or convert currencies.</li>
      <li><b>Price is not performance.</b> A higher price doesn't always mean a faster card, and GPU Atlas doesn't copy benchmark results. Each card's page links to independent reviews.</li>
      <li><b>Bars are to scale.</b> Each bar's length is proportional to its value within that list.</li>
      <li><b>Spotted something out of date?</b> Email <a href="mailto:${esc(D.CONTACT)}">${esc(D.CONTACT)}</a>.</li></ul></div>
    ${RANK_JS}`;
  return layout({ title: "GPU price rankings 2026: cheapest to most expensive graphics cards, AI PCs and workstations — GPU Atlas", desc: `Every GPU ranked by price: gaming cards at Indian street prices and US launch prices, price per GB for AI, workstation cards, AI PCs and Macs, laptop GPUs and data-center chips. Updated ${D.updated}.`, canonical: `${SITE}/gpu-price-ranking/`, depth, body, og: hasOg("gpu-price-ranking") ? "gpu-price-ranking" : null, active: "prices",
    jsonld: { "@context": "https://schema.org", "@type": "ItemList", name: "Graphics cards in India ranked by street price", itemListElement: inCards.map((g, i) => ({ "@type": "ListItem", position: i + 1, name: g.name, url: gpuUrl(g.id) })) } });
}

// ---------- GPU prices by country ----------
function countryData() {
  const C = D.COUNTRY_PRICES; if (!C) return null;
  const fx = C.fx.perEUR, toUSD = (v, cur) => (v / fx[cur]) * fx.USD;
  const ids = Object.keys(C.prices).filter((id) => BY_ID[id]);
  const local = (cc, id) => cc === "IN" ? (inRow(BY_ID[id]) && !inRow(BY_ID[id]).oos ? inRow(BY_ID[id]).v : null) : C.prices[id][cc] ?? null;
  const rows = C.countries.map((c) => {
    const items = ids.map((id) => { const v = local(c.cc, id); if (v == null) return null; const usdv = toUSD(v, c.cur), us = C.prices[id].US; const pre = usdv / (1 + (C.vat[c.cc] || 0)); return { id, v, usd: usdv, pre, ratio: usdv / us, ratioPre: pre / us }; }).filter(Boolean);
    const avg = (k) => items.reduce((a, x) => a + x[k], 0) / items.length;
    return { ...c, items, index: Math.round(avg("ratio") * 100), indexPre: Math.round(avg("ratioPre") * 100) };
  }).filter((r) => r.items.length >= 3);
  return { C, ids, rows, toUSD };
}
function countryPage() {
  const X = countryData(); if (!X) return null;
  const { C, ids, rows } = X, depth = 1, p = up(depth);
  const link = (g) => `${p}gpu/${g.id}/${SUF}`;
  const fmtLocal = (v, c) => new Intl.NumberFormat(c.locale, { style: "currency", currency: c.cur, maximumFractionDigits: 0 }).format(v);
  const usd0 = (v) => "$" + Math.round(v).toLocaleString("en-US");
  const shelf = rows.slice().sort((a, b) => a.index - b.index), pre = rows.slice().sort((a, b) => a.indexPre - b.indexPre);
  const idxList = (id, list, key, lab) => rankList(id, list.map((r) => ({ name: r.name, v: r[key], show: `${r[key]}`, sub: `${r.items.length} cards compared · ${esc(r.taxNote)}${r.cc === "US" ? " · the baseline" : ""}` })), { ascLabel: "Cheapest country first", descLabel: "Most expensive first" });
  const cheapest = shelf[0], dearest = shelf[shelf.length - 1];
  const table = `<div class="table-wrap" tabindex="0" role="region" aria-label="Prices by country (scrolls sideways)"><table class="data country-table"><thead><tr><th>Card</th>${rows.map((r) => `<th>${esc(r.name)}</th>`).join("")}</tr></thead><tbody>${ids.map((id) => { const g = BY_ID[id];
    const cells = rows.map((r) => r.items.find((x) => x.id === id) || null), vals = cells.filter(Boolean).map((x) => x.usd), lo = Math.min(...vals), hi = Math.max(...vals);
    return `<tr><td><a class="model-link" href="${link(g)}">${esc(g.name)}</a></td>${cells.map((x, i) => x ? `<td class="num${x.usd === lo ? " lo" : x.usd === hi ? " hi" : ""}">${esc(usd0(x.usd))}<div class="sub">${esc(fmtLocal(x.v, rows[i]))}</div></td>` : `<td class="num dim">—</td>`).join("")}</tr>`; }).join("")}</tbody></table></div>`;
  const srcs = rows.map((r) => `<li>${esc(r.name)}: <a href="${esc(r.src)}" target="_blank" rel="noopener">GPUPrix ${esc(r.name)}</a>${r.cc === "IN" ? ` (from the <a href="${dir(p + "price-drops/")}">India price tracker</a>)` : ""}</li>`).join("");
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${dir(p) || "./"}">Database</a> / <a href="${dir(p + "gpu-price-ranking/")}">Price rankings</a></nav>
    <div class="page-head"><p class="eyebrow">Rankings</p><h1>Where are graphics cards cheapest? GPU prices by country</h1>
      <p class="lead">The same five popular cards priced in ${rows.length} countries, converted to US dollars at official exchange rates. 100 means the same as the US; 120 means 20% more.</p>
      <div class="meta"><span>Prices checked ${esc(fmtDate(C.checked))}</span><span>Exchange rates: ECB, ${esc(fmtDate(C.fx.date))}</span></div></div>
    <div class="rank-facts">
      <div class="vs-card"><span class="vs-budget">Cheapest country</span><b>${esc(cheapest.name)}</b><span class="vs-price">${cheapest.index}</span><span class="sub">${cheapest.index < 100 ? `${100 - cheapest.index}% below` : cheapest.index > 100 ? `${cheapest.index - 100}% above` : "Same as"} US prices</span></div>
      <div class="vs-card"><span class="vs-budget">Most expensive country</span><b>${esc(dearest.name)}</b><span class="vs-price">${dearest.index}</span><span class="sub">${dearest.index - 100}% above US prices</span></div>
      <div class="vs-card"><span class="vs-budget">India</span><b>${(() => { const r = rows.find((x) => x.cc === "IN"); return r ? `Rank ${shelf.indexOf(r) + 1} of ${rows.length}` : "—"; })()}</b><span class="vs-price">${(rows.find((x) => x.cc === "IN") || {}).index || "—"}</span><span class="sub">Price index, US = 100</span></div></div>
    <section class="section rank-sec" id="shelf"><h2>Price you pay in the shop</h2><p class="sub">Shelf prices, as advertised. These include VAT or GST in Germany, the UK, Japan, Australia and India, but not sales tax in the US and Canada, which is added at checkout.</p>${idxList("r-shelf", shelf, "index")}</section>
    <section class="section rank-sec" id="before-tax"><h2>Before tax</h2><p class="sub">The same prices with each country's standard VAT or GST removed (Germany 19%, UK 20%, Japan 10%, Australia 10%, India 18%), for a like-for-like comparison of what shops charge.</p>${idxList("r-pre", pre, "indexPre")}</section>
    <section class="section" id="by-card"><h2>Every card in every country</h2><p class="sub">US dollars, with the local price underneath. Green is the cheapest country for that card, red the most expensive.</p>${table}${C.notes ? `<p class="sub">${Object.values(C.notes).map(esc).join(" ")}</p>` : ""}</section>
    <div class="section finder-method"><h2>How this is worked out</h2><ul class="facts">
      <li><b>Same tracker everywhere.</b> Each price is the lowest new-card listing in that country on GPUPrix on ${esc(fmtDate(C.checked))} (India: the monthly India tracker, same source). Cards out of stock at their lowest price are left out.</li>
      <li><b>Official exchange rates.</b> Converted with the European Central Bank's euro reference rates for ${esc(fmtDate(C.fx.date))}. Your bank or card will charge a slightly different rate.</li>
      <li><b>The index</b> averages each card's price as a share of its US price, over the cards available in that country.</li>
      <li><b>Not included:</b> shipping, warranty differences (many makers only honour warranty in the country of purchase), and sales tax in the US and Canada.</li>
      <li><b>Sources:</b></li></ul><ul class="plain">${srcs}<li>Exchange rates: <a href="${esc(D.SOURCES[C.fx.src].u)}" target="_blank" rel="noopener">European Central Bank</a></li></ul></div>
    ${RANK_JS}`;
  return layout({ title: `GPU prices by country: where graphics cards are cheapest (${fmtDate(C.checked)}) — GPU Atlas`, desc: `RTX 5060, 5070, 5070 Ti, 5080 and RX 9070 XT prices compared across ${rows.map((r) => r.name).join(", ")}, in US dollars at ECB exchange rates, with and without tax.`, canonical: `${SITE}/gpu-prices-by-country/`, depth, body, og: hasOg("gpu-prices-by-country") ? "gpu-prices-by-country" : null, active: "prices" });
}
// ---------- India vs world: the same card's shop price in each country, in rupees ----------
function worldData() {
  const C = D.COUNTRY_PRICES; if (!C) return null;
  const fx = C.fx.perEUR;
  const countries = C.countries.filter((c) => c.cc !== "IN").map((c) => ({ cc: c.cc, name: c.name, cur: c.cur, locale: c.locale, toINR: fx.INR / fx[c.cur], preTax: c.cc === "US" || c.cc === "CA" }));
  const cards = Object.keys(C.prices).map((id) => BY_ID[id]).filter((g) => g && inRow(g) && !inRow(g).oos).map((g) => ({ id: g.id, name: g.name, mem: memText(g) || "", in: inRow(g).v, local: C.prices[g.id] }));
  return { C, countries, cards };
}
function worldPage() {
  const X = worldData(); if (!X || !X.cards.length) return null;
  const { C, countries, cards } = X, depth = 1, p = up(depth);
  const link = (id) => `${p}gpu/${id}/${SUF}`;
  const rs = (v) => inr(Math.round(v));
  const head = `<tr><th>Card</th><th>India</th>${countries.map((c) => `<th>${esc(c.name)}${c.preTax ? "*" : ""}</th>`).join("")}</tr>`;
  const rows = cards.map((card) => { const vals = countries.map((c) => card.local[c.cc] == null ? null : card.local[c.cc] * c.toINR);
    return `<tr><td><a class="model-link" href="${link(card.id)}">${esc(card.name)}</a><div class="sub">${esc(card.mem)}</div></td><td class="num"><b>${esc(inr(card.in))}</b></td>${vals.map((v) => v == null ? `<td class="num dim">—</td>` : `<td class="num">${esc(rs(v))}<div class="sub">${v < card.in ? "−" : "+"}${Math.abs(Math.round((v - card.in) / card.in * 100))}% vs India</div></td>`).join("")}</tr>`; }).join("");
  const payload = { cards, countries };
  const cardOpts = cards.map((c) => `<option value="${esc(c.id)}"${c.id === "rtx-5070" ? " selected" : ""}>${esc(c.name)} (${esc(c.mem)})</option>`).join("");
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${dir(p) || "./"}">Home</a> / <a href="${dir(p + "price-drops/")}">Price tracker</a></nav>
    <div class="page-head"><h1>GPU prices: India vs the world</h1>
      <p class="lead">How the price of the same graphics card in Indian shops compares with shops in the US, UK, Germany, Japan, Australia and Canada, all in rupees.</p>
      <div class="meta"><span>India prices checked ${esc(fmtDate(IN_NOW.checked))}</span><span>Other countries checked ${esc(fmtDate(C.checked))}</span><a href="${dir(p + "gpu-prices-by-country/")}">Price index by country</a></div></div>
    <form class="ab-calc wv-pick" id="wvForm" onsubmit="return false"><label class="wide">Graphics card<select id="wvCard">${cardOpts}</select></label></form>
    <div class="ab-out" id="wvOut" aria-live="polite"></div>
    <section class="section"><h2>Every tracked card</h2><p class="sub">Shop prices converted to rupees. * US and Canadian prices are before sales tax, which is added at checkout; other countries include VAT or GST.</p>
      <div class="table-wrap" tabindex="0" role="region" aria-label="India vs world prices (scrolls sideways on small screens)"><table class="data country-table">${`<thead>${head}</thead>`}<tbody>${rows}</tbody></table></div></section>
    <div class="section finder-method"><h2>How this is worked out</h2><ul class="facts">
      <li><b>India:</b> this week's lowest in-stock price from the <a href="${dir(p + "price-drops/")}">India price tracker</a>.</li>
      <li><b>Other countries:</b> the lowest new-card listing in each country on GPUPrix on ${esc(fmtDate(C.checked))}, converted to rupees at the European Central Bank's reference rates for ${esc(fmtDate(C.fx.date))}.</li>
      <li><b>Taxes:</b> shop prices include each country's VAT or GST (India 18% GST), except the US and Canada, where sales tax is added at checkout.</li></ul></div>
    <script>(function(){var P=${JSON.stringify(payload).replace(/</g, "\\u003c")};
      var $=function(i){return document.getElementById(i)},f=function(v){return"\u20b9"+Math.round(v).toLocaleString("en-IN")},lf=function(v,c){try{return new Intl.NumberFormat(c.locale,{style:"currency",currency:c.cur,maximumFractionDigits:0}).format(v)}catch(e){return v}};
      function run(){var card=P.cards.find(function(x){return x.id===$("wvCard").value})||P.cards[0];
        var rows=P.countries.filter(function(c){return card.local[c.cc]!=null}).map(function(c){return{c:c,local:card.local[c.cc],v:card.local[c.cc]*c.toINR}}).sort(function(a,b){return a.v-b.v});
        var max=Math.max.apply(null,[card.in].concat(rows.map(function(x){return x.v})));
        var bar=function(v,cls){return'<span class="ab-bar '+cls+'"><i style="width:'+Math.max(4,Math.round(v/max*100))+'%"></i></span>'};
        $("wvOut").innerHTML='<ol class="ab-list"><li class="ab-in"><span class="ab-c"><b>India</b><span class="sub">Lowest in-stock price this week</span></span>'+bar(card.in,"in")+'<span class="ab-v"><b>'+f(card.in)+'</b></span></li>'+rows.map(function(x){var d=x.v-card.in;
          return'<li><span class="ab-c"><b>'+x.c.name+'</b><span class="sub">'+lf(x.local,x.c)+(x.c.preTax?", before sales tax":"")+'</span></span>'+bar(x.v,d<0?"lo":"hi")+'<span class="ab-v"><b>'+f(x.v)+'</b><span class="sub">'+(d<0?"\u2212":"+")+Math.abs(Math.round(d/card.in*100))+'% vs India</span></span></li>'}).join("")+'</ol>';}
      $("wvCard").addEventListener("change",run);run();})();</script>`;
  return layout({ title: `GPU prices in India vs the US, UK, Japan and more, in rupees (${fmtDate(IN_NOW.checked)}) — GPU Atlas`, desc: `RTX 5060, 5070, 5070 Ti, 5080 and RX 9070 XT: this week's Indian price next to the same card's price in the US, UK, Germany, Japan, Australia and Canada, converted to rupees.`, canonical: `${SITE}/india-vs-world/`, depth, body, og: hasOg("gpu-prices-by-country") ? "gpu-prices-by-country" : null, active: "world" });
}
// The old /buy-abroad/ address forwards here.
const movedPage = (to) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Moved — GPU Atlas</title><link rel="canonical" href="${to}"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url=${to}"></head><body><p>This page moved to <a href="${to}">${to}</a>.</p></body></html>`;
// ---------- GPU news: Markdown posts in content/news/*.md ----------
// Front matter: title, date (YYYY-MM-DD), summary, author (optional, defaults to D.AUTHOR), and "source:" lines as "Title | https://url".
const NEWS_DIR = path.join(ROOT, "content", "news"), NEWS_URL = `${SITE}/news/`;
function inlineMd(t) {
  return esc(t).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, a, u) => /^https?:/.test(u) ? `<a href="${u}" target="_blank" rel="noopener">${a}</a>` : `<a href="${u}">${a}</a>`);
}
function mdToHtml(md) {
  const out = []; let list = null, para = [];
  const flush = () => { if (para.length) { out.push(`<p>${inlineMd(para.join(" "))}</p>`); para = []; } if (list) { out.push(`<ul>${list.map((x) => `<li>${inlineMd(x)}</li>`).join("")}</ul>`); list = null; } };
  for (const line of md.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) { flush(); continue; }
    const bq = t.match(/^>\s+(.*)$/); if (bq) { flush(); out.push(`<blockquote>${inlineMd(bq[1])}</blockquote>`); continue; }
    const im = t.match(/^!\[([^\]]*)\]\((\S+?)(?:\s+"([^"]*)")?\)$/);
    if (im) { flush(); const src = im[2].replace(/^img\//, "../img/"); out.push(`<figure class="post-fig"><img src="${esc(src)}" alt="${esc(im[1])}" loading="lazy" width="1200">${im[3] ? `<figcaption>${inlineMd(im[3])}</figcaption>` : ""}</figure>`); continue; }
    const h = t.match(/^(#{2,3})\s+(.*)$/); if (h) { flush(); out.push(`<h${h[1].length}>${inlineMd(h[2])}</h${h[1].length}>`); continue; }
    const li = t.match(/^[-*]\s+(.*)$/); if (li) { if (para.length) { out.push(`<p>${inlineMd(para.join(" "))}</p>`); para = []; } (list = list || []).push(li[1]); continue; }
    if (list) flush(); para.push(t);
  }
  flush(); return out.join("\n");
}
function loadNews() {
  if (!fs.existsSync(NEWS_DIR)) return [];
  return fs.readdirSync(NEWS_DIR).filter((f) => f.endsWith(".md") && !f.startsWith("_")).map((f) => {
    const raw = fs.readFileSync(path.join(NEWS_DIR, f), "utf8"), m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
    if (!m) { console.warn(`! content/news/${f}: missing front matter; skipped`); return null; }
    const meta = { sources: [] };
    for (const line of m[1].split(/\r?\n/)) { const kv = line.match(/^(\w+):\s*(.*)$/); if (!kv) continue;
      if (kv[1] === "source") { const [t, u] = kv[2].split("|").map((x) => x.trim()); if (u) meta.sources.push({ t, u }); } else meta[kv[1]] = kv[2].trim(); }
    if (!meta.title || !/^\d{4}-\d{2}-\d{2}$/.test(meta.date || "")) { console.warn(`! content/news/${f}: needs a title and a YYYY-MM-DD date; skipped`); return null; }
    if (meta.draft === "true") return null;
    return { slug: f.replace(/\.md$/, ""), ...meta, author: meta.author || D.AUTHOR || "GPU Atlas", html: mdToHtml(m[2]), readMin: Math.max(1, Math.round(m[2].split(/\s+/).length / 220)) };
  }).filter(Boolean).sort((a, b) => b.date.localeCompare(a.date));
}
const NEWS = loadNews();
function newsPage(n) {
  const depth = 2, p = up(depth), i = NEWS.indexOf(n), more = NEWS.filter((x) => x !== n).slice(0, 3);
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${dir(p) || "./"}">Home</a> / <a href="${dir(p + "news/")}">GPU news</a></nav>
    <article class="post"><header class="post-head"><h1>${esc(n.title)}</h1>${n.summary ? `<p class="lead">${esc(n.summary)}</p>` : ""}
      <p class="post-by">By <b>${esc(n.author)}</b> <span class="sub">${esc(fmtDate(n.date))}${n.readMin ? ` · ${n.readMin} min read` : ""}</span></p></header>
      ${n.image ? `<figure class="post-hero"><img src="../img/${esc(n.image)}" alt="${esc(n.imageAlt || n.title)}" width="1200" height="630"><figcaption>Graphic: GPU Atlas, made from the sources listed below.</figcaption></figure>` : ""}
      <div class="prose post-body">${n.html}</div>
      ${n.sources.length ? `<section class="post-src"><h2>Sources</h2><ul>${n.sources.map((x) => `<li><a href="${esc(x.u)}" target="_blank" rel="noopener">${esc(x.t || x.u)}</a></li>`).join("")}</ul></section>` : ""}
      <p class="post-note sub">Graphics are original work by GPU Atlas, drawn from the figures in the sources above. Quotes are attributed to the people and publications that reported them. This article is for information only.</p>
      <p class="post-cta"><a class="btn primary" href="${dir(p + "price-drops/")}">See this week's GPU prices in India</a></p></article>
    ${more.length ? `<section class="section"><h2>More GPU news</h2><ul class="news-list">${more.map((x) => newsCard(x, p)).join("")}</ul></section>` : ""}`;
  const jsonld = { "@context": "https://schema.org", "@type": "NewsArticle", headline: n.title, datePublished: n.date, dateModified: n.date, author: { "@type": "Person", name: n.author }, publisher: { "@type": "Organization", name: "GPU Atlas", url: SITE }, mainEntityOfPage: `${NEWS_URL}${n.slug}/`, description: n.summary || "" };
  if (n.image) jsonld.image = `${NEWS_URL}img/${n.image}`;
  return layout({ title: `${n.title} — GPU Atlas`, desc: n.summary || n.title, canonical: `${NEWS_URL}${n.slug}/`, depth, body, jsonld, active: "news", og: hasOg(`news-${n.slug}`) ? `news-${n.slug}` : null });
}
const newsCard = (x, p) => `<li><a class="news-card" href="${dir(`${p}news/${x.slug}/`)}">${x.image ? `<img class="news-thumb" src="${p}news/img/${esc(x.image)}" alt="" loading="lazy" width="1200" height="630">` : ""}<time datetime="${esc(x.date)}">${esc(fmtDate(x.date))}</time><b>${esc(x.title)}</b>${x.summary ? `<span>${esc(x.summary)}</span>` : ""}</a></li>`;
function newsIndex() {
  const depth = 1, p = up(depth);
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${dir(p) || "./"}">Home</a></nav>
    <div class="page-head"><h1>GPU news for Indian buyers</h1><p class="lead">Launches, prices and policy news that change what a graphics card costs in India. Every post links its sources.</p>
      <div class="meta"><a href="${NEWS_URL}feed.xml">Follow by RSS</a><a href="${dir(p + "price-drops/")}">India price tracker</a></div></div>
    <ul class="news-list big">${NEWS.map((x) => newsCard(x, p)).join("")}</ul>`;
  return layout({ title: "GPU news for Indian buyers: launches, prices and policy — GPU Atlas", desc: "GPU launches, price trends and policy news that affect graphics card prices in India, with sources for every post.", canonical: NEWS_URL, depth, body, active: "news" });
}
function newsFeed() {
  const items = NEWS.slice(0, 30).map((n) => `  <item>\n    <title>${xml(n.title)}</title>\n    <link>${NEWS_URL}${n.slug}/</link>\n    <guid isPermaLink="true">${NEWS_URL}${n.slug}/</guid>\n    <pubDate>${new Date(n.date + "T06:00:00Z").toUTCString()}</pubDate>\n    <dc:creator>${xml(n.author)}</dc:creator>\n    <description>${xml(n.summary || "")}</description>\n  </item>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">\n<channel>\n  <title>GPU Atlas: GPU news for Indian buyers</title>\n  <link>${NEWS_URL}</link>\n  <atom:link href="${NEWS_URL}feed.xml" rel="self" type="application/rss+xml"/>\n  <description>GPU launches, prices and policy news that affect graphics card prices in India.</description>\n  <language>en-in</language>\n${items}\n</channel>\n</rss>\n`;
}

// ---------- Every GPU in the database, by brand and year ----------
function allGpusPage() {
  const depth = 1, p = up(depth);
  const yr = (g) => { const m = String(g.launch || "").match(/(19|20)\d\d/); return m ? m[0] : "Unknown"; };
  const rows = LIST.map((g) => ({ id: g.id, n: g.name, b: g.brand, y: yr(g), s: D.SEGMENTS[g.seg] || g.seg, m: memText(g) || "", st: D.STATUS[g.status] || g.status }));
  const brands = [...new Set(rows.map((r) => r.b))].sort();
  const segs = [...new Set(rows.map((r) => r.s))];
  const byBrand = brands.map((b) => { const list = rows.filter((r) => r.b === b).sort((x, y) => (y.y > x.y ? 1 : y.y < x.y ? -1 : x.n.localeCompare(y.n)));
    return `<section class="section ag-brand" data-brand="${esc(b)}"><h2>${esc(b)} <span class="sub">${list.length} GPUs</span></h2><ul class="ag-list">${list.map((r) => `<li data-q="${esc((r.n + " " + r.y + " " + r.s).toLowerCase())}" data-seg="${esc(r.s)}"><a href="${p}gpu/${r.id}/${SUF}"><b>${esc(r.n)}</b><span>${esc(r.y)} · ${esc(r.s)}${r.m ? ` · ${esc(r.m)}` : ""}</span></a></li>`).join("")}</ul></section>`; }).join("");
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${dir(p) || "./"}">Home</a></nav>
    <div class="page-head"><h1>Every GPU in GPU Atlas</h1><p class="lead">${LIST.length} graphics processors from ${brands.length} makers, each with a full spec sheet and its sources. We add more every day, working back to the first 3D cards of the 1990s.</p></div>
    <div class="toolbar"><input class="field search" type="search" id="agQ" placeholder="Search, like GTX 980 or 2008" aria-label="Search GPUs"><select class="field" id="agSeg" aria-label="Type"><option value="">All types</option>${segs.map((x) => `<option>${esc(x)}</option>`).join("")}</select><span class="spacer"></span><span class="result-count" id="agN"></span></div>
    ${byBrand}
    <script>(function(){var q=document.getElementById("agQ"),sg=document.getElementById("agSeg"),n=document.getElementById("agN"),items=[].slice.call(document.querySelectorAll(".ag-list li")),secs=[].slice.call(document.querySelectorAll(".ag-brand"));
      function run(){var t=q.value.trim().toLowerCase(),s=sg.value,c=0;items.forEach(function(li){var ok=(!t||li.getAttribute("data-q").indexOf(t)>=0)&&(!s||li.getAttribute("data-seg")===s);li.hidden=!ok;if(ok)c++});secs.forEach(function(x){x.hidden=!x.querySelector("li:not([hidden])")});n.textContent=c+" GPUs";}
      q.addEventListener("input",run);sg.addEventListener("change",run);run();})();</script>`;
  return layout({ title: `Every GPU: ${LIST.length} graphics cards and chips with full specs — GPU Atlas`, desc: `A list of ${LIST.length} GPUs from ${brands.join(", ")}, by brand and year, each linked to a full spec sheet with sources.`, canonical: `${SITE}/all-gpus/`, depth, body, active: "database" });
}
function countryOgSvg() {
  const X = countryData(); const list = X.rows.slice().sort((a, b) => a.index - b.index);
  const max = Math.max(...list.map((r) => r.index));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#f3f4f7"/><rect width="1200" height="12" fill="#1d3fb8"/>
  <image x="80" y="50" width="272" height="50" href="${LOGO_URI}"/>
  <text x="80" y="160" font-family="Inter" font-weight="700" font-size="50" fill="#1b2140">Where are GPUs cheapest?</text>
  <text x="80" y="204" font-family="Inter" font-size="26" fill="#4a4740">Price index, US = 100 · same 5 cards · ${xml(fmtDate(X.C.checked))}</text>
  ${list.map((r, i) => { const y = 240 + i * 50, w = Math.round((r.index / max) * 640); return `<text x="80" y="${y + 30}" font-family="Inter" font-weight="600" font-size="24" fill="#1b2140">${xml(r.name)}</text><rect x="330" y="${y + 10}" width="${w}" height="26" rx="4" fill="#1d3fb8"/><text x="${340 + w}" y="${y + 31}" font-family="Inter" font-weight="700" font-size="24" fill="#1b2140">${r.index}</text>`; }).join("")}
  <text x="1120" y="600" text-anchor="end" font-family="Inter" font-weight="700" font-size="24" fill="#1b2140">gpuatlas.in</text>
</svg>`;
}
function rankingOgSvg() {
  const inCards = LIST.filter((g) => g.seg === "desktop" && inRow(g) && !inRow(g).oos).sort((a, b) => inRow(a).v - inRow(b).v);
  const pick = [inCards[0], inCards[Math.floor(inCards.length / 2)], inCards[inCards.length - 1]].filter(Boolean);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#f3f4f7"/><rect width="1200" height="12" fill="#1d3fb8"/>
  <image x="80" y="60" width="326" height="60" href="${LOGO_URI}"/>
  <text x="80" y="200" font-family="Inter" font-weight="700" font-size="58" fill="#1b2140">Every GPU, cheapest to</text>
  <text x="80" y="270" font-family="Inter" font-weight="700" font-size="58" fill="#1d3fb8">most expensive</text>
  ${pick.map((g, i) => `<rect x="${80 + i * 352}" y="320" width="328" height="170" rx="16" fill="#fff" stroke="#e3e5e1"/><text x="${104 + i * 352}" y="365" font-family="Inter" font-weight="600" font-size="22" fill="#5a6180">${["Cheapest", "Middle", "Most expensive"][i]} in India</text><text x="${104 + i * 352}" y="415" font-family="Inter" font-weight="700" font-size="30" fill="#1b2140">${xml(shortName(g.name))}</text><text x="${104 + i * 352}" y="465" font-family="Inter" font-weight="700" font-size="34" fill="#1d3fb8">${xml(inr(inRow(g).v))}</text>`).join("")}
  <text x="80" y="570" font-family="Inter" font-size="24" fill="#5a6180">Gaming, AI value per GB, workstation, AI PCs, laptops, data center · gpuatlas.in</text>
</svg>`;
}

// ---------- AI model checker: "Can my GPU run this model?" ----------
// Parameter counts (billions) from each model's official model card. MoE models must hold all parameters in memory.
const AI_MODELS = [
  ["llama32-3b", "Llama 3.2 3B", 3.21], ["gemma3-4b", "Gemma 3 4B", 4.3], ["llama31-8b", "Llama 3.1 8B", 8.03], ["qwen3-8b", "Qwen3 8B", 8.2],
  ["gemma3-12b", "Gemma 3 12B", 12.2], ["phi4-14b", "Phi-4 14B", 14.7], ["qwen3-14b", "Qwen3 14B", 14.8], ["gptoss-20b", "gpt-oss-20b (MoE)", 21],
  ["mistral-small-24b", "Mistral Small 3.1 24B", 24], ["gemma3-27b", "Gemma 3 27B", 27.4], ["qwen3-30b-a3b", "Qwen3 30B-A3B (MoE)", 30.5], ["qwen3-32b", "Qwen3 32B", 32.8],
  ["r1-distill-32b", "DeepSeek-R1-Distill-Qwen 32B", 32.8], ["llama33-70b", "Llama 3.3 70B", 70.6], ["gptoss-120b", "gpt-oss-120b (MoE)", 117],
  ["qwen3-235b", "Qwen3 235B-A22B (MoE)", 235], ["deepseek-r1", "DeepSeek-R1 671B (MoE)", 671]
];
const AI_Q = [["q4", "4-bit (most popular)", 0.56], ["q8", "8-bit (higher quality)", 1.06], ["f16", "16-bit (full quality)", 2]];
const AI_CTX = [["short", "Chat (up to 8K tokens)", 0], ["long", "Long documents (32K tokens)", 0.1], ["vlong", "Very long (128K tokens)", 0.35]];
const aiNeed = (b, bpp, extra) => Math.ceil(b * bpp * (1.2 + extra) * 10) / 10;

function aiCheckerPage() {
  const depth = 1, p = up(depth);
  const link = (g) => `${p}gpu/${g.id}/${SUF}`;
  const gpus = LIST.filter((g) => ["desktop", "laptop", "pro"].includes(g.seg) && !["rumored", "roadmap"].includes(g.status) && typeof g.specs.mem === "number")
    .map((g) => ({ id: g.id, n: g.name, m: g.specs.mem, s: g.seg, cur: g.status === "current", in: inRow(g) && !inRow(g).oos ? inRow(g).v : null, us: g.msrp || null, u: link(g) }));
  const data = { models: AI_MODELS, q: AI_Q, ctx: AI_CTX, gpus };
  const groups = [["desktop", "Graphics cards"], ["laptop", "Laptop GPUs"], ["pro", "Workstation cards"]].map(([k, l]) => `<optgroup label="${l}">${gpus.filter((g) => g.s === k).sort((a, b) => a.n.localeCompare(b.n, "en", { numeric: true })).map((g) => `<option value="${g.id}">${esc(g.n)} (${g.m} GB)</option>`).join("")}</optgroup>`).join("");
  const macs = [16, 24, 32, 36, 48, 64, 96, 128, 192, 256, 512].map((m) => `<option value="mac-${m}">Mac with ${m} GB unified memory</option>`).join("");
  const sizes = [4, 6, 8, 10, 12, 16, 20, 24, 32, 48, 96].map((m) => `<option value="mem-${m}">Another GPU with ${m} GB</option>`).join("");
  const table = AI_MODELS.map(([, n, b]) => `<tr><td>${esc(n)}</td><td class="num">${b} B</td>${AI_Q.map(([, , bpp]) => `<td class="num">~${aiNeed(b, bpp, 0)} GB</td>`).join("")}</tr>`).join("");
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${dir(p) || "./"}">Database</a> / <a href="${dir(p + "guides/")}">Guides</a></nav>
    <div class="page-head"><p class="eyebrow">Local AI</p><h1>Can my GPU run this AI model?</h1>
      <p class="lead">Pick a model and your graphics card, laptop or Mac. You'll see how much memory the model needs, whether it fits, and the cheapest GPUs that can run it.</p></div>
    <form class="ai-form" id="aif" onsubmit="return false" autocomplete="off">
      <label><span>Model</span><select id="aim">${AI_MODELS.map(([id, n, b]) => `<option value="${id}"${id === "qwen3-14b" ? " selected" : ""}>${esc(n)} · ${b}B parameters</option>`).join("")}<option value="custom">Another model (enter size)</option></select></label>
      <label id="aicw" hidden><span>Parameters (billions)</span><input id="aic" type="number" min="0.5" step="0.1" inputmode="decimal" value="7"></label>
      <label><span>Quality</span><select id="aiq">${AI_Q.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join("")}</select></label>
      <label><span>Context length</span><select id="aix">${AI_CTX.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join("")}</select></label>
      <label class="wide"><span>Your GPU</span><select id="aig"><option value="">I don't have one yet</option>${groups}<optgroup label="Mac">${macs}</optgroup><optgroup label="By memory size">${sizes}</optgroup></select></label>
    </form>
    <div class="ai-result" id="air" aria-live="polite"></div>
    <div class="section"><h2>Memory needed for popular models</h2><p class="sub">Model weights plus about 20% for the context cache and runtime, for chats up to about 8,000 tokens. Longer contexts need more.</p>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Table (scrolls sideways on small screens)"><table class="data"><thead><tr><th>Model</th><th>Parameters</th><th>4-bit</th><th>8-bit</th><th>16-bit</th></tr></thead><tbody>${table}</tbody></table></div></div>
    <div class="section finder-method"><h2>How the estimate works</h2><ul class="facts">
      <li><b>Memory ≈ parameters × bytes per parameter, plus overhead.</b> 4-bit formats use about 0.56 bytes per parameter, 8-bit about 1.06 and 16-bit 2, plus about 20% for the context cache and the runtime. Long contexts add more.</li>
      <li><b>Mixture-of-experts models</b> (marked MoE) only use some parameters per token, but all of them must fit in memory to run at full speed.</li>
      <li><b>Macs</b> share memory between the processor and graphics. macOS lets the GPU use roughly three quarters of it by default, so we count 75%.</li>
      <li><b>If a model doesn't fit,</b> tools like llama.cpp and Ollama can split it between GPU and system memory, but it runs many times slower.</li>
      <li><b>These are estimates.</b> Real use depends on the exact file format, the app and the settings. Parameter counts come from each model's official model card.</li></ul>
      <p class="sub">More detail: <a href="${dir(p + "guides/vram-for-local-llms/")}">How much VRAM do you need for local AI?</a></p></div>
    <script type="application/json" id="aidata">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>
    <script>(function(){var D=JSON.parse(document.getElementById("aidata").textContent),$=function(i){return document.getElementById(i);};
      var M={},Q={},X={},G={};D.models.forEach(function(m){M[m[0]]=m;});D.q.forEach(function(q){Q[q[0]]=q;});D.ctx.forEach(function(c){X[c[0]]=c;});D.gpus.forEach(function(g){G[g.id]=g;});
      var need=function(b,bpp,ex){return Math.ceil(b*bpp*(1.2+ex)*10)/10;},inr=function(v){return"\\u20b9"+Math.round(v).toLocaleString("en-IN");},esc=function(s){return String(s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});};
      try{var h=new URLSearchParams(location.hash.slice(1));if(h.get("m")&&(M[h.get("m")]||h.get("m")==="custom"))$("aim").value=h.get("m");if(h.get("b"))$("aic").value=h.get("b");if(h.get("q")&&Q[h.get("q")])$("aiq").value=h.get("q");if(h.get("x")&&X[h.get("x")])$("aix").value=h.get("x");if(h.get("g"))$("aig").value=h.get("g");}catch(e){}
      function gpuMem(v){if(!v)return null;if(v.indexOf("mac-")===0){var m=+v.slice(4);return{name:"Mac with "+m+" GB",mem:m,usable:Math.floor(m*0.75),mac:true};}if(v.indexOf("mem-")===0){var n=+v.slice(4);return{name:"A GPU with "+n+" GB",mem:n,usable:n};}var g=G[v];return g?{name:g.n,mem:g.m,usable:g.m,u:g.u}:null;}
      function price(g){return (g.in?inr(g.in)+" in India today · ":"")+(g.us?"$"+g.us.toLocaleString("en-US")+" US launch price":"")+(g.cur?"":" · previous generation");}
      function run(){var mid=$("aim").value,custom=mid==="custom";$("aicw").hidden=!custom;
        var b=custom?Math.max(0.5,parseFloat($("aic").value)||0):M[mid][2],name=custom?b+"B-parameter model":M[mid][1],q=Q[$("aiq").value],x=X[$("aix").value];
        var n=need(b,q[2],x[2]),g=gpuMem($("aig").value),html="";
        html+='<div class="ai-need"><span class="sub">'+esc(name)+" at "+esc(q[1].split(" (")[0])+'</span><b>~'+n+' GB</b><span class="sub">of GPU memory needed</span></div>';
        if(g){var ok=g.usable>=n,tight=!ok&&g.usable>=n*0.85,cls=ok?"good":tight?"tight":"no",msg;
          if(ok)msg="Fits. "+esc(g.name)+" has "+(g.mac?g.usable+" GB usable for graphics":g.mem+" GB")+", leaving about "+Math.round((g.usable-n)*10)/10+" GB spare.";
          else if(tight)msg="Tight. "+esc(g.name)+" has "+(g.mac?g.usable+" GB usable":g.mem+" GB")+". It may work with a shorter context or a slightly smaller file.";
          else{msg="Doesn't fit. "+esc(g.name)+" has "+(g.mac?g.usable+" GB usable":g.mem+" GB")+". It would spill into system memory and run many times slower.";
            var alt=D.q.filter(function(qq){return qq[2]<q[2]&&need(b,qq[2],x[2])<=g.usable;});if(alt.length)msg+=" At "+alt[alt.length-1][1].split(" (")[0]+" it needs ~"+need(b,alt[alt.length-1][2],x[2])+" GB and would fit.";}
          html+='<div class="ai-verdict '+cls+'"><b>'+(ok?"Yes":tight?"Maybe":"No")+'</b><p>'+msg+'</p></div>';}
        var fit=D.gpus.filter(function(x){return x.s!=="laptop"&&x.m>=n&&x.us;}).sort(function(a,c){return (c.cur-a.cur)||a.us-c.us||a.m-c.m;});
        var cards=fit.filter(function(x){return x.s!=="pro";}).slice(0,4),pros=fit.filter(function(x){return x.s==="pro";}).slice(0,2);
        var macNeed=Math.ceil(n/0.75),macOpt=[16,24,32,36,48,64,96,128,192,256,512].filter(function(m){return m>=macNeed;})[0];
        html+='<div class="ai-fit"><h2>Lowest-priced GPUs that fit</h2>'+(cards.length||pros.length?'<ul class="ai-list">'+cards.concat(pros).map(function(x){return'<li><a href="'+x.u+'">'+esc(x.n)+'</a><span class="num">'+x.m+' GB</span><span class="sub">'+esc(price(x))+(x.s==="pro"?" · workstation card":"")+'</span></li>';}).join("")+'</ul>':'<p>No single current graphics card has enough memory. You would need several GPUs, a data-centre GPU or a Mac with lots of unified memory.</p>')+
          (macOpt?'<p class="sub">On a Mac: about '+macOpt+' GB of unified memory or more.</p>':'<p class="sub">Too large even for the biggest Mac.</p>')+'</div>';
        var params=new URLSearchParams({m:mid,q:$("aiq").value,x:$("aix").value});if(custom)params.set("b",b);if($("aig").value)params.set("g",$("aig").value);
        var url=location.origin+location.pathname+"#"+params.toString(),txt=g?(g.name+(g.usable>=n?" can run ":" can't run ")+name+" at "+q[1].split(" (")[0]+". Check your GPU:"):("How much GPU memory does "+name+" need? Check here:");
        html+='<div class="ai-share"><button class="btn" type="button" id="aicopy">Copy link to this result</button><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text='+encodeURIComponent(txt+" "+url)+'">Share on WhatsApp</a><a class="btn" target="_blank" rel="noopener" href="https://x.com/intent/post?text='+encodeURIComponent(txt)+"&url="+encodeURIComponent(url)+'">Post on X</a></div>';
        $("air").innerHTML=html;$("aicopy").addEventListener("click",function(){var b=this;try{navigator.clipboard.writeText(url).then(function(){b.textContent="Link copied";setTimeout(function(){b.textContent="Copy link to this result";},1800);});}catch(e){}});}
      ["aim","aiq","aix","aig"].forEach(function(i){$(i).addEventListener("change",run);});$("aic").addEventListener("input",run);run();
      try{if(location.hash)history.replaceState(null,"",location.pathname+location.search);}catch(e){}})();</script>`;
  return layout({ title: "Can my GPU run this AI model? Local LLM memory checker — GPU Atlas", desc: "Check whether Llama, Qwen, Gemma, DeepSeek or gpt-oss fit in your GPU, laptop or Mac at 4-bit, 8-bit or 16-bit, and find the cheapest GPUs that can run them.", canonical: `${SITE}/ai-checker/`, depth, body, og: hasOg("ai-checker") ? "ai-checker" : null, active: "ai",
    jsonld: { "@context": "https://schema.org", "@type": "WebApplication", name: "Can my GPU run this AI model?", url: `${SITE}/ai-checker/`, applicationCategory: "UtilitiesApplication", operatingSystem: "Any", offers: { "@type": "Offer", price: "0", priceCurrency: "INR" } } });
}
// ---------- Search landing pages: "best GPU under ₹X in India" and "GPU to run <model>" ----------
// Each page answers one question people type into search, from the same dated, sourced India prices.
const BUDGET_PAGES = [[40000, "40000", "₹40,000"], [50000, "50000", "₹50,000"], [60000, "60000", "₹60,000"], [75000, "75000", "₹75,000"], [100000, "1-lakh", "₹1 lakh"], [125000, "125000", "₹1.25 lakh"], [150000, "150000", "₹1.5 lakh"], [200000, "2-lakh", "₹2 lakh"]]
  .map(([max, slug, label]) => ({ max, slug, label, cards: inPool.filter((g) => inRow(g).v <= max).sort(inRank) })).filter((b) => b.cards.length);
const AI_POOL = LIST.filter((g) => g.seg === "desktop" && typeof g.specs.mem === "number" && inRow(g) && !inRow(g).oos);
const bigModel = (mem) => { const fit = AI_MODELS.filter(([, , b]) => mem - aiNeed(b, AI_Q[0][2], 0) >= 0.5); return fit.length ? fit[fit.length - 1][1] : null; };
const AI_NOTE = "Most AI apps are built for NVIDIA's CUDA first. AMD and Intel cards run models in llama.cpp, Ollama and LM Studio, but fewer other tools support them.";
const srcLink = (r) => { const s = D.SOURCES[r.src]; return s ? `<a href="${esc(s.u)}" rel="noopener" target="_blank">source</a>` : ""; };
const BUDGET_URL = (b) => `${SITE}/best-gpu-under/${b.slug}/`, AI_URL = (id) => `${SITE}/ai/${id}/`;

function budgetPage(b) {
  const depth = 2, p = up(depth), link = (g) => `${p}gpu/${g.id}/${SUF}`;
  const top = b.cards[0], alt = b.cards.find((x) => x.brand !== top.brand) || b.cards[1], tr = inRow(top);
  const ai = (g) => { const m = bigModel(memNum(g) || 0); return m ? `Runs AI models up to ${m} at 4-bit` : "Too little memory for most AI models"; };
  const rows = b.cards.map((g) => { const r = inRow(g); return `<tr><td><a class="model-link" href="${link(g)}">${esc(g.name)}</a><div class="sub">${esc(memText(g) || "")} · ${esc(useFor(g))}</div><div class="sub">${esc(ai(g))}</div></td><td class="num">${esc(inr(r.v))}</td><td><span class="sub">${esc(fmtDate(r.date))} · ${srcLink(r)}</span></td></tr>`; }).join("");
  const others = BUDGET_PAGES.filter((x) => x !== b).map((x) => `<a href="${dir(`${p}best-gpu-under/${x.slug}/`)}">Under ${esc(x.label)}</a>`).join(" · ");
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${dir(p) || "./"}">Database</a> / <a href="${dir(p + "best-gpu-india/")}">Best GPU in India</a></nav>
    <div class="page-head"><h1>Best graphics card under ${esc(b.label)} in India</h1>
      <p class="lead">At today's shop prices the best card under ${esc(b.label)} is the <a href="${link(top)}">${esc(top.name)}</a> at ${esc(inr(tr.v))}. Good for ${esc(useFor(top))}. ${esc(ai(top))}.</p>
      <div class="meta"><span>Prices checked ${esc(fmtDate(IN_NOW.checked))}</span><span>${b.cards.length} cards in stock under ${esc(b.label)}</span><a href="${dir(p + "gpu-finder/")}">GPU finder</a></div></div>
    ${alt ? `<p>Prefer ${esc(alt.brand)}? The <a href="${link(alt)}">${esc(alt.name)}</a> costs ${esc(inr(inRow(alt).v))}.</p>` : ""}
    <div class="section"><h2>Every card under ${esc(b.label)}, best first</h2>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Table (scrolls sideways on small screens)"><table class="data"><thead><tr><th>Card</th><th>Lowest price</th><th>Checked</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="sub">Lowest new-card listing found by ${IN_BY}, including GST. Cards out of stock at their lowest price are left out. Cards are ordered by tier (their US launch price), then memory.</p></div>
    <div class="section"><h2>Gaming or AI?</h2><ul class="facts">
      <li><b>For games</b>, the tier matters most: a higher tier is faster within its generation. Check the reviews linked on each card's page before you buy.</li>
      <li><b>For AI</b>, memory matters most: it decides which models fit. Use the <a href="${dir(p + "ai-checker/")}">AI model checker</a> to test a specific model. ${esc(AI_NOTE)}</li></ul></div>
    <div class="section"><h2>Other budgets</h2><p>${others}</p></div>`;
  return layout({ title: `Best GPU under ${b.label} in India (${IN_ED.label}) — GPU Atlas`, desc: `Best graphics card under ${b.label} in India: ${top.name} at ${inr(tr.v)}. All ${b.cards.length} in-stock cards under ${b.label} at real shop prices, checked ${fmtDate(IN_NOW.checked)}.`, canonical: BUDGET_URL(b), depth, body, active: "guides",
    jsonld: [{ "@context": "https://schema.org", "@type": "Article", headline: `Best graphics card under ${b.label} in India`, dateModified: IN_NOW.checked, publisher: { "@type": "Organization", name: "GPU Atlas" }, mainEntityOfPage: BUDGET_URL(b) },
      { "@context": "https://schema.org", "@type": "ItemList", itemListElement: b.cards.map((g, i) => ({ "@type": "ListItem", position: i + 1, name: g.name, url: gpuUrl(g.id) })) }] });
}

function aiModelPage([id, name, b]) {
  const depth = 2, p = up(depth), link = (g) => `${p}gpu/${g.id}/${SUF}`;
  const need = AI_Q.map(([, ql, bpp]) => [ql, aiNeed(b, bpp, 0), aiNeed(b, bpp, AI_CTX[1][2])]);
  const q4 = need[0][1];
  const fits = AI_POOL.filter((g) => g.specs.mem - q4 >= 0.5).sort((x, y) => inRow(x).v - inRow(y).v);
  const nv = fits.find((g) => g.brand === "NVIDIA");
  const lead = fits.length ? `${esc(name)} needs about ${q4} GB of graphics memory at 4-bit. The cheapest card in India that fits it is the <a href="${link(fits[0])}">${esc(fits[0].name)}</a> (${esc(memText(fits[0]))}) at ${esc(inr(inRow(fits[0]).v))}${nv && nv !== fits[0] ? `. The cheapest NVIDIA card is the <a href="${link(nv)}">${esc(nv.name)}</a> at ${esc(inr(inRow(nv).v))}` : ""}.`
    : `${esc(name)} needs about ${q4} GB of memory even at 4-bit, more than any single graphics card sold in Indian shops. You need several GPUs, a workstation card, or a computer with a lot of shared memory, like a Mac Studio or an AMD Ryzen AI Max machine.`;
  const rows = fits.slice(0, 8).map((g) => { const r = inRow(g); return `<tr><td><a class="model-link" href="${link(g)}">${esc(g.name)}</a><div class="sub">${esc(memText(g))}, ${g.specs.mem - q4 >= 2 ? "room for longer chats" : "fits, short chats"}</div></td><td class="num">${esc(inr(r.v))}</td><td><span class="sub">${esc(fmtDate(r.date))} · ${srcLink(r)}</span></td></tr>`; }).join("");
  const others = AI_MODELS.filter((m) => m[0] !== id).map((m) => `<a href="${dir(`${p}ai/${m[0]}/`)}">${esc(m[1])}</a>`).join(" · ");
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${dir(p) || "./"}">Database</a> / <a href="${dir(p + "ai-checker/")}">AI model checker</a></nav>
    <div class="page-head"><h1>Which GPU can run ${esc(name)}?</h1><p class="lead">${lead}</p>
      <div class="meta"><span>${b} billion parameters</span><span>Prices checked ${esc(fmtDate(IN_NOW.checked))}</span><a href="${dir(p + "ai-checker/")}">Check your own GPU</a></div></div>
    <div class="section"><h2>Memory needed</h2>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Memory needed (scrolls sideways on small screens)"><table class="data"><thead><tr><th>Precision</th><th>Short chats</th><th>Long documents (32K)</th></tr></thead><tbody>${need.map(([ql, s, l]) => `<tr><td>${esc(ql)}</td><td class="num">~${s} GB</td><td class="num">~${l} GB</td></tr>`).join("")}</tbody></table></div>
      <p class="sub">Model weights plus about 20% for the chat cache and runtime. Real use varies with the app and settings. Parameter count from the official model card.</p></div>
    ${fits.length ? `<div class="section"><h2>Cheapest cards in India that run it at 4-bit</h2>
      <div class="table-wrap" tabindex="0" role="region" aria-label="Cheapest cards (scrolls sideways on small screens)"><table class="data"><thead><tr><th>Card</th><th>Lowest price</th><th>Checked</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="sub">${esc(AI_NOTE)}</p></div>` : ""}
    <div class="section"><h2>Other models</h2><p>${others}</p></div>`;
  return layout({ title: `GPU to run ${name}: memory needed and cheapest cards in India — GPU Atlas`, desc: `${name} needs about ${q4} GB of VRAM at 4-bit.${fits.length ? ` Cheapest card in India that runs it: ${fits[0].name} at ${inr(inRow(fits[0]).v)}.` : ""} Memory for 4, 8 and 16-bit, with dated shop prices.`, canonical: AI_URL(id), depth, body, active: "ai",
    jsonld: { "@context": "https://schema.org", "@type": "Article", headline: `Which GPU can run ${name}?`, dateModified: IN_NOW.checked, publisher: { "@type": "Organization", name: "GPU Atlas" }, mainEntityOfPage: AI_URL(id) } });
}

function searchHubPage() {
  const depth = 1, p = up(depth);
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${dir(p) || "./"}">Database</a> / <a href="${dir(p + "guides/")}">Guides</a></nav>
    <div class="page-head"><h1>Quick answers for gamers and AI users</h1><p class="lead">Pick your budget or the AI model you want to run. Each answer uses Indian shop prices checked ${esc(fmtDate(IN_NOW.checked))}.</p></div>
    <div class="section"><h2>I play games: best card under…</h2><ul class="facts">${BUDGET_PAGES.map((b) => `<li><a href="${dir(`${p}best-gpu-under/${b.slug}/`)}">${esc(b.label)}</a>: ${esc(b.cards[0].name)} at ${esc(inr(inRow(b.cards[0]).v))}</li>`).join("")}</ul></div>
    <div class="section"><h2>I run AI: which GPU for…</h2><ul class="facts">${AI_MODELS.map(([id, n, b]) => `<li><a href="${dir(`${p}ai/${id}/`)}">${esc(n)}</a>: about ${aiNeed(b, AI_Q[0][2], 0)} GB at 4-bit</li>`).join("")}</ul></div>`;
  return layout({ title: "Best GPU by budget and by AI model, India — GPU Atlas", desc: "Quick answers: the best graphics card under each budget in India, and which GPU runs each popular AI model, at dated shop prices.", canonical: `${SITE}/best-gpu-under/`, depth, body, active: "guides" });
}

function aiOgSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#f3f4f7"/><rect width="1200" height="12" fill="#1d3fb8"/>
  <image x="80" y="60" width="326" height="60" href="${LOGO_URI}"/>
  <text x="80" y="230" font-family="Inter" font-weight="700" font-size="68" fill="#1b2140">Can my GPU run</text>
  <text x="80" y="310" font-family="Inter" font-weight="700" font-size="68" fill="#1d3fb8">this AI model?</text>
  <text x="80" y="390" font-family="Inter" font-size="32" fill="#4a4740">Llama, Qwen, Gemma, DeepSeek, gpt-oss: memory needed</text>
  <text x="80" y="436" font-family="Inter" font-size="32" fill="#4a4740">at 4, 8 and 16-bit, and the cheapest GPUs that fit.</text>
  <text x="80" y="570" font-family="Inter" font-weight="700" font-size="28" fill="#1b2140">gpuatlas.in/ai-checker</text>
</svg>`;
}

// ---------- social preview images ----------
function xml(s) { return String(s).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[c])); }
function wrap(text, max) { const words = text.split(" "); const lines = [""]; for (const w of words) { const l = lines[lines.length - 1]; if ((l + " " + w).trim().length > max && l) lines.push(w); else lines[lines.length - 1] = (l + " " + w).trim(); } return lines; }
const LOGO_URI = "data:image/png;base64," + fs.readFileSync(path.join(ROOT, "assets/brand/logo-light.png")).toString("base64");
function ogSvg(g) {
  const color = BRAND_COLOR[g.brand] || "#1d3fb8";
  const name = g.name.replace(/ \(unconfirmed\)$/, "");
  const size = name.length > 30 ? 58 : 72;
  const lines = wrap(name, name.length > 30 ? 26 : 22).slice(0, 2);
  const ks = keyStats(g).map((x) => {
    let v = String(x.v), u = x.u || "";
    if (v.length > 9) { const m = /^([~≈]?[\d.,]+)\s*([A-Za-z]{1,6})/.exec(v); if (!m) return null; v = m[1]; u = m[2]; }
    return { k: x.k, v, u };
  }).filter((x) => x && x.k !== "CPU").slice(0, 4);
  const w = ks.length ? Math.floor(1040 / ks.length) : 0;
  const baseY = 160 + lines.length * (size + 8);
  const stats = ks.map((x, i) => {
    const xPos = 80 + i * w;
    const val = x.v; const ls = x.k.length > 14 ? 17 : 20;
    return `<g><rect x="${xPos}" y="${baseY + 40}" width="${w - 20}" height="150" rx="14" fill="#ffffff" stroke="#e6e4e0"/>
      <text x="${xPos + 24}" y="${baseY + 84}" font-family="Inter" font-weight="600" font-size="${ls}" fill="#77726b" letter-spacing="1">${xml(x.k.toUpperCase())}</text>
      <text x="${xPos + 24}" y="${baseY + 150}" font-family="Inter" font-weight="700" font-size="46" fill="#1a1917">${xml(val)}<tspan dx="8" font-size="22" font-weight="600" fill="#77726b">${xml(x.u || "")}</tspan></text></g>`;
  }).join("");
  const launch = [fmtDate(g.launch), g.msrp ? `${money(g.msrp, "US")} at launch` : ""].filter(Boolean).join(" · ");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#fafaf9"/>
  <rect width="1200" height="12" fill="${color}"/>
  <text x="80" y="110" font-family="Inter" font-weight="600" font-size="26"><tspan fill="${color}">${xml(g.brand.toUpperCase())}</tspan><tspan dx="16" fill="#77726b">${xml((D.SEGMENTS[g.seg] + " · " + g.arch).toUpperCase())}</tspan></text>
  ${lines.map((l, i) => `<text x="80" y="${190 + i * (size + 8)}" font-family="Inter" font-weight="700" font-size="${size}" fill="#1a1917">${xml(l)}</text>`).join("")}
  ${stats}
  <image x="80" y="553" width="190" height="35" href="${LOGO_URI}"/>
  <text x="292" y="580" font-family="Inter" font-size="24" fill="#77726b">Spec sheet · prices by country · sources</text>
  <text x="1120" y="580" text-anchor="end" font-family="Inter" font-size="24" fill="#4a4743">${xml(launch)}</text>
</svg>`;
}
function defaultSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#f3f4f7"/><rect width="1200" height="12" fill="#1d3fb8"/>
  <image x="80" y="140" width="652" height="120" href="${LOGO_URI}"/>
  <text x="80" y="310" font-family="Inter" font-size="40" fill="#4a4743">NVIDIA, AMD, Intel &amp; Apple GPU reference</text>
  <text x="80" y="380" font-family="Inter" font-size="30" fill="#77726b">${LIST.length} spec sheets · launch prices by country · sources</text>
</svg>`;
}
function renderPngs() {
  let Resvg;
  try { ({ Resvg } = require("@resvg/resvg-js")); } catch (e) { console.warn("! @resvg/resvg-js not installed — skipping social images"); return 0; }
  const fontDir = path.join(__dirname, "fonts");
  const fontFiles = fs.existsSync(fontDir) ? fs.readdirSync(fontDir).filter((f) => /\.(ttf|otf)$/.test(f)).map((f) => path.join(fontDir, f)) : [];
  const opts = { font: { fontFiles, loadSystemFonts: fontFiles.length === 0, defaultFontFamily: "Inter" }, fitTo: { mode: "width", value: 1200 } };
  const render = (svg) => new Resvg(svg, opts).render().asPng();
  fs.mkdirSync(path.join(OUT, "og"), { recursive: true });
  fs.writeFileSync(path.join(OUT, "og", "default.png"), render(defaultSvg()));
  let n = 0;
  for (const g of LIST.filter((x) => !x.catalog)) { fs.writeFileSync(path.join(OUT, "og", `${g.id}.png`), render(ogSvg(g))); n++; }
  fs.writeFileSync(path.join(OUT, "og", "ai-checker.png"), render(aiOgSvg())); n++;
  if (IN_NOW) { fs.writeFileSync(path.join(OUT, "og", "gpu-price-ranking.png"), render(rankingOgSvg())); n++; }
  if (D.COUNTRY_PRICES) { fs.writeFileSync(path.join(OUT, "og", "gpu-prices-by-country.png"), render(countryOgSvg())); n++; }
  if (IN_NOW) {
    fs.writeFileSync(path.join(OUT, "og", "best-gpu-india.png"), render(bestOgSvg()));
    fs.mkdirSync(path.join(OUT, "best-gpu-india"), { recursive: true });
    fs.writeFileSync(path.join(OUT, "best-gpu-india", SHARE_FILE), new Resvg(shareSvg(), { ...opts, fitTo: { mode: "width", value: 1080 } }).render().asPng());
    n += 2;
  }
  return n;
}

// ---------- Homepage data (design A): price tag, gamer rows, AI rows ----------
function homeTag() {
  const drops = IN_PREV ? TRACKED().filter((x) => !inRow(x).oos && IN_PREV.prices[x.id] && inRow(x).v < IN_PREV.prices[x.id].v).sort((a, b) => pct(inRow(a).v, IN_PREV.prices[a.id].v) - pct(inRow(b).v, IN_PREV.prices[b.id].v)) : [];
  const g = drops[0] || (BY_ID["rtx-5070"] && inRow(BY_ID["rtx-5070"]) ? BY_ID["rtx-5070"] : IN_PICKS[0] && IN_PICKS[0].pick); if (!g) return null;
  const r = inRow(g), was = IN_PREV && IN_PREV.prices[g.id] ? IN_PREV.prices[g.id].v : null;
  const fx = D.COUNTRY_PRICES && D.COUNTRY_PRICES.fx && D.COUNTRY_PRICES.fx.perEUR;
  const conv = g.msrp && fx ? Math.round(g.msrp * fx.INR / fx.USD / 100) * 100 : null;
  const dd = new Date(r.date + "T00:00:00Z");
  const move = was == null ? "" : r.v === was ? " Same as at the last check." : ` ${r.v < was ? "Down" : "Up"} ${Math.abs(pct(r.v, was))}% since the last check.`;
  return { id: g.id, head: drops[0] ? "Biggest drop this week" : "Popular this week", name: `${g.name}, ${memText(g) || ""}`.replace(/, $/, ""), price: inr(r.v), note: `Lowest in-stock price, checked ${dd.getUTCDate()} ${MONTHS[dd.getUTCMonth()].slice(0, 3)} at ${(IN_NOW.prices[g.id] && IN_NOW.prices[g.id].shop) || "GPUPrix"}.${move}`, launch: conv ? `Launch price $${g.msrp}, about ${inr(conv)} before GST` : "", hist: IN_HIST.filter((x) => x.prices[g.id]).map((x) => [x.checked, x.prices[g.id].v]), chg: was == null ? null : pct(r.v, was) };
}
function homeTracker() {
  return TRACKED().map((g) => { const d = dealInfo(g), c = d.was != null ? pct(d.r.v, d.was) : null;
    return { id: g.id, name: g.name, sub: `${memText(g) || ""}${d.r.note ? `. ${d.r.note}` : ""}`, v: d.r.v, price: inr(d.r.v), date: fmtDate(d.r.date), chg: c == null ? null : c, was: d.was != null ? inr(d.was) : null, vsL: d.vsL, lv: d.L ? inr(d.L.v) : null, basis: d.L ? d.L.basis : "", low: inr(d.low), k: d.k, t: d.t, oos: !!d.r.oos }; }).sort((a, b) => a.v - b.v);
}
function homeGame() {
  return [["1080p", 0], ["1440p", 349], ["4K", 749]].map(([k, min]) => { const g = inPool.filter((x) => x.msrp >= min).sort((a, b) => inRow(a).v - inRow(b).v)[0]; return g ? { k, id: g.id, name: g.name, price: inr(inRow(g).v), sub: `${memText(g) || ""}. ${useFor(g)[0].toUpperCase()}${useFor(g).slice(1)}.` } : null; }).filter(Boolean);
}
function homeAi() {
  return ["llama31-8b", "qwen3-14b", "gptoss-20b"].map((id) => { const m = AI_MODELS.find((x) => x[0] === id); if (!m) return null; const need = aiNeed(m[2], AI_Q[0][2], 0);
    const g = AI_POOL.filter((x) => x.specs.mem - need >= 0.5).sort((a, b) => inRow(a).v - inRow(b).v)[0]; return g ? { k: m[1].replace(/ \(MoE\)$/, ""), model: id, name: g.name, price: inr(inRow(g).v), sub: `${memText(g)}. ${m[1].replace(/ \(MoE\)$/, "")} needs about ${need} GB at 4-bit.` } : null; }).filter(Boolean);
}

// ---------- index (SPA) with SEO additions ----------
function indexHtml() {
  let html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const head = `  <link rel="canonical" href="${SITE}/">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${SITE}/">
  <meta property="og:image" content="${SITE}/og/default.png">
  <meta name="twitter:card" content="summary_large_image">
${SUF ? `  <script>window.GPU_ATLAS_LINK_SUFFIX=${JSON.stringify(SUF)};</script>\n` : ""}`;
  const homeData = IN_NOW ? { news: NEWS.slice(0, 3).map((n) => ({ slug: n.slug, title: n.title, date: fmtDate(n.date), summary: n.summary || "", image: n.image || "" })), checked: fmtDate(IN_NOW.checked), edition: IN_ED.label, tag: homeTag(), tracker: homeTracker(), summary: snapshotSummary(IN_NOW, IN_PREV), game: homeGame(), ai: homeAi(), picks: IN_PICKS.filter((x) => [60000, 100000, 125000, 200000].includes(x.max)).map((x) => ({ id: x.pick.id, label: x.label, name: x.pick.name, price: inr(inRow(x.pick).v), mem: `${memText(x.pick) || ""} · ${useFor(x.pick).split(",")[0]}` })) } : null;
  html = html.replace("</head>", head + (homeData ? `  <script>window.GPU_ATLAS_HOME=${JSON.stringify(homeData).replace(/</g, "\\u003c")};</script>\n` : "") + "</head>");
  html = html.replace(/(href|src)="assets\/([\w-]+\.(?:css|js))"/g, (m, a, f) => `${a}="assets/${f}?v=${ASSET_V}"`);
  html = html.replace(/<nav class="nav" aria-label="Main">[\s\S]*?<\/nav>/, `<nav class="nav" aria-label="Main">${NAV("", true).map(([l, h, k]) => `<a href="${h}"${k === "finder" ? ' class="cta"' : ""}${["database", "compare"].includes(k) ? ` data-route="${k}"` : ""}>${l}</a>`).join("")}</nav>`);
  html = html.replace(/<footer class="site-footer">[\s\S]*?<\/footer>/, footerHtml("", true));
  // crawlable directory: series by brand (visible), every spec sheet (collapsed)
  const byBrand = BRANDS.map((b) => `<div><h3><a href="brands/${brandSlug(b)}/${SUF}">${b}</a></h3><div class="chips-list">${SERIES.filter((x) => x.brand === b).map((x) => `<a href="series/${x.slug}/${SUF}">${esc(x.brand === "Apple" ? x.series : x.series.replace(/^(NVIDIA|AMD|Intel) /, ""))}${x.seg === "laptop" && !/laptop/i.test(x.series) ? " laptop" : ""}</a>`).join("")}</div></div>`).join("");
  const all = BRANDS.map((b) => `<p><b>${b}:</b> ${LIST.filter((g) => g.brand === b).map((g) => `<a href="gpu/${g.id}/${SUF}">${esc(g.name)}</a>`).join(" · ")}</p>`).join("");
  const allIndex = `  <section class="container all-index" aria-label="Browse"><h2>Browse by brand and series</h2><p class="sub">Every family in the database, with links to each model's spec sheet.</p><div class="browse-grid">${byBrand}</div>
    <details><summary>All ${LIST.length} spec sheets</summary>${all}</details></section>\n`;
  html = html.replace("  <div class=\"tray\"", allIndex + "  <div class=\"tray\"");
  if (SUF) html = html.replace(/href="(guides|gpu-finder|architectures|glossary|about|compare|privacy|terms|brands\/[a-z]+)\/"/g, `href="$1/${SUF}"`);
  return html;
}

// ---------- SEO: static architecture, series, glossary, about and VRAM pages ----------
const slug = (x) => String(x).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const archSlug = (name, brand) => slug(name.startsWith(brand) || brand === "Apple" ? name : `${brand} ${name}`);
const ARCH_LIST = D.ARCHS.map((a) => ({ ...a, slug: archSlug(a.name, a.brand), items: LIST.filter((g) => g.arch === a.name && (g.brand === a.brand || (a.brand === "NVIDIA" && g.brand === "NVIDIA"))) })).filter((a) => a.items.length);
const archFor = (g) => ARCH_LIST.find((a) => a.items.includes(g));
const SERIES = (() => { const m = new Map(); LIST.forEach((g) => { const k = `${g.brand}|${g.series}|${g.seg}`; if (!m.has(k)) m.set(k, { brand: g.brand, series: g.series, seg: g.seg, items: [] }); m.get(k).items.push(g); });
  const out = [...m.values()].filter((x) => x.items.length >= 2); const used = new Set();
  out.forEach((x) => { let sl = slug(`${x.series.toLowerCase().startsWith(x.brand.toLowerCase()) ? "" : x.brand + " "}${x.series}${["laptop"].includes(x.seg) && !/laptop/i.test(x.series) ? " laptop" : ""}`); while (used.has(sl)) sl += "-" + x.seg; used.add(sl); x.slug = sl; }); return out; })();
const seriesFor = (g) => SERIES.find((x) => x.items.includes(g));
const crumbsLd = (items) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map(([n, u], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: u })) });

function seriesPage(x) {
  const depth = 2, p = up(depth), canonical = `${SITE}/series/${x.slug}/`;
  const items = x.items.slice().sort((a, b) => (b.msrp || 0) - (a.msrp || 0) || (b.launch || "").localeCompare(a.launch || ""));
  const dates = items.map((g) => g.launch).filter((d) => /^\d{4}/.test(d || "")).sort();
  const prices = items.map((g) => g.msrp).filter(Boolean);
  const mems = items.map(memNum).filter(Boolean);
  const name = x.brand === "Apple" ? `Apple ${x.series} chips` : `${x.brand} ${x.series.replace(new RegExp("^" + x.brand + " ", "i"), "")} ${D.SEGMENTS[x.seg].toLowerCase()}`;
  const lead = `The ${name} family has ${items.length} models${dates.length ? `, launched ${fmtDate(dates[0])}${dates.length > 1 && dates[0] !== dates[dates.length - 1] ? ` to ${fmtDate(dates[dates.length - 1])}` : ""}` : ""}${prices.length > 1 ? `, at US launch prices from ${money(Math.min(...prices), "US")} to ${money(Math.max(...prices), "US")}` : ""}${mems.length > 1 && Math.min(...mems) !== Math.max(...mems) ? `, with ${Math.min(...mems)} GB to ${Math.max(...mems)} GB of memory` : ""}.`;
  const arch = archFor(items[0]);
  const link = (g) => `${p}gpu/${g.id}/${SUF}`;
  const ladder = items[0].msrp ? ladderChart(items.find((g) => g.msrp), link).replace(/<h3>Price ladder:[^<]*<\/h3>/, "<h3>US launch prices</h3>").replace(/class="m-hi"/g, 'class="m-s1"').replace(/class="t1 b"/g, 'class="t1"').replace(/<g class="row">/, '<a href="' + link(items.find((g) => g.msrp)) + '"><g class="row">').replace(/(<\/g>)(<a href|<\/svg>)/, "$1</a>$2").replace('<figure class="viz">', '<figure class="viz" style="max-width:760px">') : "";
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${dir(p) || "./"}">Database</a> / <a href="${dir(p + "brands/" + brandSlug(x.brand) + "/")}">${esc(x.brand)}</a> / Series</nav>
    <div class="page-head"><h1>${esc(name)}: every model compared</h1><p class="lead">${esc(lead)}${arch ? ` Architecture: <a href="${dir(p + "architectures/" + arch.slug + "/")}">${esc(arch.name)}</a>.` : ""}</p></div>
    <div class="section">${tableRows(items, [colModel, colLaunch, colCores, colMem, colBw, colPower, colUS], depth)}</div>
    ${ladder ? `<div class="section">${ladder}</div>` : ""}
    <p class="sub">Not sure which to buy? Try the <a href="${dir(p + "gpu-finder/")}">GPU finder</a>.</p>`;
  return layout({ title: `${name}: specs and prices of all ${items.length} models — GPU Atlas`, desc: `${lead} Compare specs, memory, power and launch prices side by side.`, canonical, depth, body, og: null, active: "database",
    jsonld: [{ "@context": "https://schema.org", "@type": "ItemList", name, numberOfItems: items.length, itemListElement: items.map((g, i) => ({ "@type": "ListItem", position: i + 1, url: gpuUrl(g.id), name: g.name })) },
      crumbsLd([["GPU database", `${SITE}/`], [x.brand, `${SITE}/brands/${brandSlug(x.brand)}/`], [name, canonical]])] });
}

function archPage(a) {
  const depth = 2, p = up(depth), canonical = `${SITE}/architectures/${a.slug}/`;
  const items = a.items.slice().sort((x, y) => (y.launch || "").localeCompare(x.launch || "") || (y.msrp || 0) - (x.msrp || 0));
  const segs = [...new Set(items.map((g) => g.seg))];
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${dir(p) || "./"}">Database</a> / <a href="${dir(p + "architectures/")}">Architectures</a></nav>
    <div class="page-head"><h1>${esc(a.brand === "Apple" || a.name.startsWith(a.brand) ? a.name : a.brand + " " + a.name)} architecture</h1>
    <p class="lead">${esc(a.key)}</p>
    <dl class="arch-facts"><div><dt>Introduced</dt><dd>${esc(a.year)}</dd></div><div><dt>Process</dt><dd>${esc(a.process)}</dd></div>${a.namesake && a.namesake !== "—" ? `<div><dt>Named after</dt><dd>${esc(a.namesake)}</dd></div>` : ""}<div><dt>Products in database</dt><dd>${items.length}</dd></div></dl></div>
    ${segs.map((sg) => `<div class="section"><h2>${esc(D.SEGMENTS[sg])}</h2>${tableRows(items.filter((g) => g.seg === sg), [colModel, colLaunch, colCores, colMem, colBw, colPower, colUS], depth)}</div>`).join("")}`;
  const title = `${a.brand === "Apple" || a.name.startsWith(a.brand) ? a.name : a.brand + " " + a.name} architecture: GPUs, specs and launch dates`;
  return layout({ title: `${title} — GPU Atlas`, desc: `${a.key} All ${items.length} ${a.name} products with specifications and launch prices.`, canonical, depth, body, og: null, active: "architectures",
    jsonld: crumbsLd([["GPU database", `${SITE}/`], ["Architectures", `${SITE}/architectures/`], [a.name, canonical]]) });
}
function archIndex() {
  const depth = 1, p = up(depth);
  const brands = [...new Set(ARCH_LIST.map((a) => a.brand))];
  const body = `<div class="page-head"><h1>GPU architectures</h1><p class="lead">Every GPU architecture in the database, newest first, with what changed in each generation.</p></div>
    ${brands.map((b) => `<div class="section"><h2>${esc(b)}</h2><ul class="guide-list">${ARCH_LIST.filter((a) => a.brand === b).sort((x, y) => String(y.year).localeCompare(String(x.year))).map((a) => `<li><a href="${dir(p + "architectures/" + a.slug + "/")}">${esc(a.name)}</a><span class="sub">${esc(a.year)} · ${esc(a.process)} · ${a.items.length} products. ${esc(a.key)}</span></li>`).join("")}</ul></div>`).join("")}`;
  return layout({ title: "GPU architectures: NVIDIA, AMD, Intel and Apple generations — GPU Atlas", desc: "NVIDIA Blackwell, Ada and Ampere, AMD RDNA and CDNA, Intel Xe and Apple M-series GPU architectures, with every product in each.", canonical: `${SITE}/architectures/`, depth, body, og: null, active: "architectures" });
}

function glossaryPage() {
  const depth = 1;
  const items = D.GLOSSARY.map(([t, d]) => ({ t, d, id: slug(t) }));
  const body = `<div class="page-head"><h1>GPU glossary</h1><p class="lead">Plain-language definitions of the terms used on spec sheets, from CUDA cores and Infinity Cache to memory bandwidth and TOPS.</p></div>
    <nav class="toc">${items.map((x) => `<a href="#${x.id}">${esc(x.t)}</a>`).join("")}</nav>
    <dl class="glossary">${items.map((x) => `<div id="${x.id}"><dt>${esc(x.t)}</dt><dd>${esc(x.d)}</dd></div>`).join("")}</dl>`;
  return layout({ title: "GPU glossary: CUDA cores, Tensor Cores, VRAM, bandwidth and more — GPU Atlas", desc: "What GPU spec-sheet terms mean: CUDA cores, stream processors, Tensor Cores, RT cores, Infinity Cache, memory bandwidth, TOPS and more.", canonical: `${SITE}/glossary/`, depth, body, og: null, active: "glossary",
    jsonld: { "@context": "https://schema.org", "@type": "DefinedTermSet", name: "GPU glossary", hasDefinedTerm: items.map((x) => ({ "@type": "DefinedTerm", name: x.t, description: x.d, url: `${SITE}/glossary/#${x.id}` })) } });
}

function aboutPage() {
  const depth = 1, p = up(depth);
  const nSrc = Object.values(D.SOURCES).filter((x) => x.u).length, nChecked = LIST.filter((g) => g.checked).length;
  const body = `<div class="page-head"><h1>About GPU Atlas</h1><p class="lead">GPU Atlas is an independent reference for graphics processors: what each one is, what it cost at launch in your country, and what it sells for now.</p></div>
    <div class="prose">
    <h2>Who runs it</h2><p>GPU Atlas was founded by Gaurav Kumar in India. It is not owned, funded or sponsored by NVIDIA, AMD, Intel, Apple or any retailer. If that ever changes, it will be stated on this page and on any affected page.</p>
    <h2>Where the numbers come from</h2><p>Specifications come from manufacturers' own spec pages, datasheets and press releases wherever they exist, and from named reviews or launch coverage when the official page is gone. Each spec sheet lists its sources and the date its figures were last checked; ${nChecked} of ${LIST.length} products have been checked against a source, and the site links to ${nSrc} sources in all.</p>
    <h2>Prices</h2><p>Launch prices are the official prices a manufacturer announced for a country; we never convert currencies. Street prices are dated snapshots of the lowest new-card price reported by a named tracker and are refreshed monthly. Apple does not sell its GPUs separately, so Apple chips have no price.</p>
    <h2>Performance</h2><p>GPU Atlas does not run benchmarks or copy other sites' benchmark results. Spec sheets link to independent reviews instead, and the <a href="${dir(p + "gpu-finder/")}">GPU finder</a> explains exactly how it ranks cards.</p>
    <h2>Corrections and contact</h2><p>Every spec sheet has a "Report an error" link that opens an email to <a href="mailto:${esc(D.CONTACT)}">${esc(D.CONTACT)}</a> with the page already filled in. Corrections are made as soon as they are confirmed against a source. For anything else, including press and partnership enquiries, write to the same address.</p>
    </div>`;
  return layout({ title: "About GPU Atlas: independent sources, prices and corrections — GPU Atlas", desc: "Who runs GPU Atlas, where its specifications and prices come from, how street prices are tracked, and how to report an error.", canonical: `${SITE}/about/`, depth, body, og: null, active: "methodology",
    jsonld: { "@context": "https://schema.org", "@type": "AboutPage", url: `${SITE}/about/`, name: "About GPU Atlas", publisher: { "@type": "Organization", name: "GPU Atlas", url: `${SITE}/`, email: D.CONTACT, logo: `${SITE}/assets/brand/icon-512.png`, founder: { "@type": "Person", name: "Gaurav Kumar" } } } });
}

// LLM memory guide: weights + ~20% for context cache and runtime (rule of thumb, stated on the page)
const LLM_SIZES = [[3, "3B"], [8, "7–8B"], [14, "13–14B"], [32, "27–32B"], [70, "70B"], [120, "~120B"], [405, "405B"]];
const LLM_FORMATS = [["4-bit (Q4)", 0.56], ["8-bit", 1.06], ["16-bit (FP16/BF16)", 2.0]];
const llmGB = (b, bytes) => Math.ceil(b * bytes * 1.2);
function vramCards(minGB) {
  const pool = LIST.filter((g) => g.status === "current" && ["desktop", "pro", "systems"].includes(g.seg) && !/laptop/i.test(g.name) && memNum(g) && memNum(g) >= minGB).sort((a, b) => memNum(a) - memNum(b) || (a.msrp || 1e9) - (b.msrp || 1e9));
  return pool.slice(0, 4);
}
GUIDES.push({
  slug: "how-much-vram-do-i-need",
  title: "How much VRAM do you need in 2026? Gaming, editing and AI",
  short: "Graphics memory needed for 1080p, 1440p and 4K gaming, video editing and local AI, with current cards at each level.",
  build() {
    const tier = (gb, label, why) => { const c = LIST.filter((g) => g.status === "current" && g.seg === "desktop" && memNum(g) === gb && g.msrp).sort((a, b) => a.msrp - b.msrp);
      return `<tr><td><b>${gb} GB</b></td><td style="white-space:normal">${label}</td><td style="white-space:normal" class="sub">${why}</td><td style="white-space:normal">${c.slice(0, 4).map((g) => `<a href="../../gpu/${g.id}/${SUF}">${esc(shortName(g.name))}</a>`).join(", ") || "—"}</td></tr>`; };
    return `<p class="lead">Graphics memory (VRAM) holds textures, the frame being drawn and, for AI, the model itself. Running out causes stutter in games and stops AI models from loading at all, so it is the first spec to check.</p>
      <div class="section"><h2>Quick answer</h2><div class="table-wrap" tabindex="0" role="region" aria-label="Table (scrolls sideways on small screens)"><table class="data"><thead><tr><th>Memory</th><th>Good for</th><th>Why</th><th>Current cards</th></tr></thead><tbody>
      ${tier(8, "1080p gaming at medium to high settings; esports", "Several 2025–26 games exceed 8 GB at high settings, causing stutter or blurry textures.")}
      ${tier(12, "1080p maxed out and 1440p gaming; photo and 1080p video editing", "Comfortable headroom at 1440p today; ray tracing and frame generation add to memory use.")}
      ${tier(16, "1440p with ray tracing, 4K gaming, 4K video editing, small AI models", "The safe choice for a card you want to keep for several years.")}
      ${tier(24, "4K with everything on, 3D rendering, 13–30B AI models", "Mostly previous-generation flagships and workstation cards.")}
      ${tier(32, "8K video, large 3D scenes, 30B+ AI models at higher quality", "Flagship and workstation territory.")}
      </tbody></table></div></div>
      <div class="section"><h2>Running AI models locally</h2><p>For local language models, memory decides which model you can run. See the <a href="../vram-for-local-llms/${SUF}">VRAM guide for local LLMs</a> for model-by-model numbers.</p></div>
      <div class="section"><h2>Find a card</h2><p>The <a href="../../gpu-finder/${SUF}">GPU finder</a> applies these memory levels automatically and flags cards that fall short.</p></div>`;
  }
});
GUIDES.push({
  slug: "vram-for-local-llms",
  title: "How much VRAM do you need to run LLMs locally?",
  short: "Estimated GPU memory for 3B to 405B language models at 4-bit, 8-bit and 16-bit precision, with current GPUs and Macs that fit.",
  build() {
    const head = `<tr><th>Model size</th>${LLM_FORMATS.map(([f]) => `<th>${f}</th>`).join("")}</tr>`;
    const rows = LLM_SIZES.map(([b, l]) => `<tr><td><b>${l}</b></td>${LLM_FORMATS.map(([, by]) => `<td class="num">~${llmGB(b, by)} GB</td>`).join("")}</tr>`).join("");
    const fit = LLM_SIZES.slice(0, 6).map(([b, l]) => { const need = llmGB(b, 0.56); const c = vramCards(need);
      return `<tr><td><b>${l}</b> at 4-bit</td><td class="num">~${need} GB</td><td style="white-space:normal">${c.map((g) => `<a href="../../gpu/${g.id}/${SUF}">${esc(shortName(g.name))}</a> <span class="sub">${memNum(g)} GB</span>`).join(", ") || "Multiple GPUs or a server"}</td></tr>`; }).join("");
    return `<p class="lead">A language model has to fit in memory to run at full speed. The rule of thumb: <b>memory ≈ parameters × bytes per parameter, plus about 20%</b> for the context cache and runtime. Longer contexts need more.</p>
      <div class="section"><h2>Estimated memory by model size</h2><div class="table-wrap" tabindex="0" role="region" aria-label="Table (scrolls sideways on small screens)"><table class="data"><thead>${head}</thead><tbody>${rows}</tbody></table></div>
      <p class="sub" style="margin-top:8px">Estimates: 4-bit uses about 0.56 bytes per parameter (typical Q4 formats), 8-bit about 1.06, 16-bit 2. Mixture-of-experts models must still fit all their parameters in memory, even though only some are active per token.</p></div>
      <div class="section"><h2>Current GPUs and Macs that fit</h2><div class="table-wrap" tabindex="0" role="region" aria-label="Table (scrolls sideways on small screens)"><table class="data"><thead><tr><th>Model</th><th>Needs</th><th>Smallest current options</th></tr></thead><tbody>${fit}</tbody></table></div>
      <p class="sub" style="margin-top:8px">Apple Macs share one pool of unified memory between CPU and GPU, so a large share of it is available to models; leave room for the system. Memory bandwidth decides how fast text is generated: compare it on each spec sheet.</p></div>
      <div class="section"><p>Want a shortlist for your budget? Choose "Local AI" in the <a href="../../gpu-finder/${SUF}">GPU finder</a>.</p></div>`;
  }
});

// Visible FAQ for each spec sheet (answers built only from the data on the page)
function faqFor(g) {
  const q = [], s = g.specs, nm = g.name, mem = memText(g);
  if (mem) q.push([`How much memory does the ${nm} have?`, `The ${nm} has ${mem}${typeof s.mem === "number" && s.memType ? ` of ${s.memType.split(" (")[0]}` : ""}${s.bus ? ` on a ${s.bus}-bit bus` : ""}${typeof s.bw === "number" ? `, giving ${fmtBw(s.bw)} of bandwidth` : ""}.`]);
  if (priceIn(g, "IN") != null) q.push([`What is the ${nm} price in India?`, `The official launch price in India was ${money(priceIn(g, "IN"), "IN")}. Retail prices change; check a current listing before buying.`]);
  if (g.msrp) { const others = COUNTRIES.filter((c) => c.code !== "US" && priceIn(g, c.code) != null).map((c) => `${money(priceIn(g, c.code), c.code)} in ${c.name}`);
    q.push([`What was the ${nm} launch price?`, `${money(g.msrp, "US")} in the United States${others.length ? `, ${others.slice(0, 4).join(", ")}` : ""}.`]); }
  const us = (g.street || []).find((r) => r.c === "US");
  if (us) q.push([`How much does the ${nm} cost now?`, `The lowest new price reported on ${fmtDate(us.date)} was ${money(us.v, "US")} in the US${g.msrp ? `, ${pct(us.v, g.msrp) > 0 ? "+" : ""}${pct(us.v, g.msrp)}% from launch` : ""}.`]);
  if (typeof s.power === "number" && g.seg === "desktop") q.push([`What power supply do I need for the ${nm}?`, `The ${nm} is rated at ${s.power} W. As a rule of thumb, allow about 250 W for the rest of the PC, so a ${Math.ceil((s.power + 250) / 50) * 50} W or larger supply; follow the card maker's recommendation for your specific model.`]);
  if (g.launch && /^\d{4}/.test(g.launch)) q.push([`When was the ${nm} released?`, `${fmtDate(g.launch)}.`]);
  return q.slice(0, 5);
}

function legalPage(kind) {
  const depth = 1;
  const today = fmtDate(BUILD_DATE);
  const privacy = `<div class="page-head"><h1>Privacy</h1><p class="lead">${D.GOATCOUNTER ? "GPU Atlas doesn't have accounts or ads and doesn't use cookies. It counts page views with GoatCounter, which doesn't track you across sites." : "GPU Atlas doesn't have accounts, ads or analytics, and doesn't use tracking cookies."}</p><div class="meta"><span>Last updated ${esc(today)}</span></div></div>
    <div class="prose">
    <h2>What's stored on your device</h2><p>Your browser keeps a few settings locally so the site remembers them: light or dark theme, the country for prices, your database filters and the cards in your compare list. They stay in your browser, aren't sent to us, and you can clear them by clearing site data. The GPU finder doesn't store your answers; a link you copy from it contains only the answers you chose.</p>
    <h2>Hosting</h2><p>The site is hosted on GitHub Pages. Like any web host, GitHub receives your IP address and browser details when you load a page, under <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement" rel="noopener">GitHub's privacy statement</a>. Fonts and images are served from this site, not from third parties.</p>
    ${D.GOATCOUNTER ? `<h2>Page view counts</h2><p>We count page views with <a href="https://www.goatcounter.com/help/privacy" rel="noopener">GoatCounter</a>, an open-source, privacy-friendly counter. It doesn't use cookies and doesn't store your IP address. For each view it records the page, the site you came from, your browser and operating system, screen size and country, so we can see which pages are useful. Counts are shown publicly on each page. If your browser sends a Do Not Track or Global Privacy Control signal, or you block the script, nothing is counted.</p>` : ""}
    <h2>Email</h2><p>If you email <a href="mailto:${esc(D.CONTACT)}">${esc(D.CONTACT)}</a>, for example to report an error, we use your message and address only to reply and to fix the site. We don't add you to a mailing list.</p>
    <h2>Links to other sites</h2><p>Spec sheets link to manufacturers, reviews, price trackers and shops. Shop and review links are plain searches: they carry no affiliate codes and we don't track clicks. Some review links open a Google search limited to that site. Those sites have their own privacy policies.</p>
    <h2>Changes</h2><p>If this changes, for example if affiliate links are added, this page will say so and show a new date.</p></div>`;
  const terms = `<div class="page-head"><h1>Terms of use</h1><p class="lead">GPU Atlas is a free reference. Please read the information on it with these terms in mind.</p><div class="meta"><span>Last updated ${esc(today)}</span></div></div>
    <div class="prose">
    <h2>Information only</h2><p>Specifications, prices and recommendations are provided for general information. We check figures against the sources listed on each page, but mistakes and changes happen. Before you buy, confirm details with the manufacturer or retailer.</p>
    <h2>Prices</h2><p>Launch prices are official prices at release. Street prices are dated snapshots from named sources and change often. GPU Atlas doesn't sell anything and isn't responsible for prices or offers on other sites.</p>
    <h2>Recommendations</h2><p>The GPU finder ranks cards using the rules explained on its page. It's a starting point, not professional advice; read independent reviews before deciding.</p>
    <h2>Shop and review links</h2><p>Links to shops and review sites are provided for convenience. GPU Atlas doesn't sell anything, isn't paid for these links and doesn't endorse any seller. Product availability, prices, warranty and returns are between you and the shop.</p>
    <h2>Trademarks</h2><p>NVIDIA, GeForce, AMD, Radeon, Intel, Arc, Apple and other product names are trademarks of their owners. GPU Atlas is independent and not affiliated with or endorsed by them.</p>
    <h2>Using our content</h2><p>You're welcome to quote and link to GPU Atlas with a credit and a link to the page. Please don't copy the site or its data in bulk without asking.</p>
    <h2>No warranty</h2><p>The site is provided as is, without warranties. To the extent the law allows, GPU Atlas isn't liable for losses from using it.</p>
    <h2>Contact</h2><p>Questions or corrections: <a href="mailto:${esc(D.CONTACT)}">${esc(D.CONTACT)}</a>.</p></div>`;
  return layout({ title: kind === "privacy" ? "Privacy — GPU Atlas" : "Terms of use — GPU Atlas", desc: kind === "privacy" ? (D.GOATCOUNTER ? "How GPU Atlas handles data: no accounts, ads or cookies; privacy-friendly page view counts." : "How GPU Atlas handles data: no accounts, ads, analytics or tracking cookies.") : "Terms for using GPU Atlas, a free GPU reference.", canonical: `${SITE}/${kind}/`, depth, body: kind === "privacy" ? privacy : terms, og: null, active: "" });
}

// ---------- build ----------
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
copyDir(path.join(ROOT, "assets"), path.join(OUT, "assets"));
fs.writeFileSync(path.join(OUT, "assets", "data-catalog.js"), CATALOG_JS);
// The browser loads the same price checks the build used (empty file when there are none).
fs.writeFileSync(path.join(OUT, "assets", "data-prices.js"), `window.GPU_ATLAS_OWN_PRICES=${OWN_PRICES ? JSON.stringify(OWN_PRICES).replace(/</g, "\\u003c") : "null"};\n`);
fs.writeFileSync(path.join(OUT, ".nojekyll"), "");
fs.copyFileSync(path.join(ROOT, "assets/brand/favicon.ico"), path.join(OUT, "favicon.ico"));
// Site-ownership files (Google Search Console, Bing) dropped in the repo root are published as-is.
for (const f of fs.readdirSync(ROOT)) if (/^google[0-9a-f]+\.html$|^BingSiteAuth\.xml$|^yandex_[0-9a-f]+\.html$/.test(f)) fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
const pngs = process.env.SKIP_IMAGES ? 0 : renderPngs();
write("index.html", indexHtml());
// Product pages go straight from h1 to section headings: lift h3/h4 inside <main> one level (styled as before via data-h).
const liftHeadings = (html) => html.replace(/<main[\s\S]*?<\/main>/, (m) => m.replace(/<h3(?=[ >])/g, '<h2 data-h="3"').replace(/<\/h3>/g, "</h2>").replace(/<h4(?=[ >])/g, '<h3 data-h="4"').replace(/<\/h4>/g, "</h3>"));
for (const g of LIST) write(`gpu/${g.id}/index.html`, liftHeadings(productPage(g)));
write("gpu/index.html", `<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=../${SUF}"><link rel="canonical" href="${SITE}/"><title>GPU Atlas</title><a href="../${SUF}">GPU database</a>`);
write("guides/index.html", guidesIndex());
write("compare/index.html", vsIndex());
for (const v of VS) write(`compare/${v.slug}/index.html`, vsPage(v));
for (const b of BRANDS) write(`brands/${brandSlug(b)}/index.html`, brandPage(b));
write("gpu-finder/index.html", finderPage());
write("laptop-gpus/index.html", laptopPage());
write("ai-checker/index.html", aiCheckerPage());
if (IN_NOW) write("gpu-price-ranking/index.html", rankingPage());
if (D.COUNTRY_PRICES) write("gpu-prices-by-country/index.html", countryPage());
write("all-gpus/index.html", allGpusPage());
{ const wv = worldPage(); if (wv) { write("india-vs-world/index.html", wv); write("buy-abroad/index.html", movedPage(`${SITE}/india-vs-world/`)); } }
if (NEWS.length && fs.existsSync(path.join(NEWS_DIR, "img"))) {
  copyDir(path.join(NEWS_DIR, "img"), path.join(OUT, "news", "img"));
  let Resvg = null; try { ({ Resvg } = require("@resvg/resvg-js")); } catch (e) {}
  if (Resvg) for (const n of NEWS) if (n.image && /\.svg$/.test(n.image)) {
    const svg = fs.readFileSync(path.join(NEWS_DIR, "img", n.image), "utf8");
    const png = new Resvg(svg, { fitTo: { mode: "width", value: 1200 }, font: { fontFiles: ["Inter-Regular.otf", "Inter-SemiBold.otf", "Inter-Bold.otf"].map((f) => path.join(__dirname, "fonts", f)), loadSystemFonts: false, defaultFontFamily: "Inter" } }).render().asPng();
    fs.mkdirSync(path.join(OUT, "og"), { recursive: true }); fs.writeFileSync(path.join(OUT, "og", `news-${n.slug}.png`), png);
  }
}
if (NEWS.length) { write("news/index.html", newsIndex()); write("news/feed.xml", newsFeed()); for (const n of NEWS) write(`news/${n.slug}/index.html`, newsPage(n)); }
if (IN_NOW) { write("best-gpu-under/index.html", searchHubPage()); for (const b of BUDGET_PAGES) write(`best-gpu-under/${b.slug}/index.html`, budgetPage(b)); for (const m of AI_MODELS) write(`ai/${m[0]}/index.html`, aiModelPage(m)); write("best-gpu-india/index.html", bestIndiaPage()); write("price-drops/index.html", priceDropsPage()); write("price-drops/feed.xml", priceFeed()); }
write("architectures/index.html", archIndex());
for (const a of ARCH_LIST) write(`architectures/${a.slug}/index.html`, archPage(a));
for (const x of SERIES) write(`series/${x.slug}/index.html`, seriesPage(x));
write("glossary/index.html", glossaryPage());
write("about/index.html", aboutPage());
write("privacy/index.html", legalPage("privacy"));
write("terms/index.html", legalPage("terms"));
write(`${INDEXNOW_KEY}.txt`, INDEXNOW_KEY);
for (const gd of GUIDES) write(`guides/${gd.slug}/index.html`, guidePage(gd));
write("404.html", layout({ title: "Page not found — GPU Atlas", desc: "This page does not exist.", canonical: `${SITE}/`, depth: 0, body: `<div class="page-head"><h1>Page not found</h1><p class="lead">That page doesn't exist. Try the <a href="${SITE}/">GPU database</a> or the <a href="${SITE}/guides/">guides</a>.</p></div>`, active: "" })
  .replace(/href="assets\//g, `href="${SITE}/assets/`).replace(/href="\.\/"/g, `href="${SITE}/"`).replace(/href="#/g, `href="${SITE}/#`).replace(/href="guides\//g, `href="${SITE}/guides/`));

const urls = [
  { loc: `${SITE}/`, lastmod: BUILD_DATE, pr: "1.0" },
  { loc: `${SITE}/guides/`, lastmod: BUILD_DATE, pr: "0.8" },
  ...GUIDES.map((g) => ({ loc: `${SITE}/guides/${g.slug}/`, lastmod: BUILD_DATE, pr: "0.8" })),
  { loc: `${SITE}/gpu-finder/`, lastmod: BUILD_DATE, pr: "0.9" },
  { loc: `${SITE}/laptop-gpus/`, lastmod: BUILD_DATE, pr: "0.9" },
  { loc: `${SITE}/ai-checker/`, lastmod: BUILD_DATE, pr: "0.9" },
  { loc: `${SITE}/gpu-price-ranking/`, lastmod: BUILD_DATE, pr: "0.9" },
  ...(D.COUNTRY_PRICES ? [{ loc: `${SITE}/gpu-prices-by-country/`, lastmod: D.COUNTRY_PRICES.checked, pr: "0.8" }] : []),
  { loc: `${SITE}/all-gpus/`, lastmod: BUILD_DATE, pr: "0.8" },
  ...(D.COUNTRY_PRICES && IN_NOW ? [{ loc: `${SITE}/india-vs-world/`, lastmod: IN_NOW.checked, pr: "0.8" }] : []),
  ...(NEWS.length ? [{ loc: NEWS_URL, lastmod: NEWS[0].date, pr: "0.7" }, ...NEWS.map((n) => ({ loc: `${NEWS_URL}${n.slug}/`, lastmod: n.date, pr: "0.6" }))] : []),
  ...(IN_NOW ? [{ loc: `${SITE}/best-gpu-under/`, lastmod: IN_NOW.checked, pr: "0.8" }, ...BUDGET_PAGES.map((b) => ({ loc: BUDGET_URL(b), lastmod: IN_NOW.checked, pr: "0.9" })), ...AI_MODELS.map((m) => ({ loc: AI_URL(m[0]), lastmod: IN_NOW.checked, pr: "0.8" })), { loc: BEST_URL, lastmod: IN_NOW.checked, pr: "0.9" }, { loc: DROPS_URL, lastmod: IN_NOW.checked, pr: "0.8" }] : []),
  { loc: `${SITE}/compare/`, lastmod: BUILD_DATE, pr: "0.7" },
  ...VS.map((v) => ({ loc: `${SITE}/compare/${v.slug}/`, lastmod: BUILD_DATE, pr: "0.7" })),
  ...BRANDS.map((b) => ({ loc: `${SITE}/brands/${brandSlug(b)}/`, lastmod: BUILD_DATE, pr: "0.8" })),
  { loc: `${SITE}/architectures/`, lastmod: BUILD_DATE, pr: "0.6" },
  ...ARCH_LIST.map((a) => ({ loc: `${SITE}/architectures/${a.slug}/`, lastmod: BUILD_DATE, pr: "0.6" })),
  ...SERIES.map((x) => ({ loc: `${SITE}/series/${x.slug}/`, lastmod: BUILD_DATE, pr: "0.7" })),
  { loc: `${SITE}/glossary/`, lastmod: BUILD_DATE, pr: "0.5" },
  { loc: `${SITE}/about/`, lastmod: BUILD_DATE, pr: "0.5" },
  { loc: `${SITE}/privacy/`, lastmod: BUILD_DATE, pr: "0.2" },
  { loc: `${SITE}/terms/`, lastmod: BUILD_DATE, pr: "0.2" },
  ...LIST.map((g) => ({ loc: gpuUrl(g.id), lastmod: g.checked || BUILD_DATE, pr: g.status === "current" ? "0.9" : "0.6" }))
];
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${xml(u.loc)}</loc><lastmod>${u.lastmod}</lastmod><priority>${u.pr}</priority></url>`).join("\n")}\n</urlset>\n`);
write("CNAME", SITE.replace(/^https?:\/\//, "") + "\n");
write("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);

console.log(`Built ${LIST.length} product pages, ${GUIDES.length} guides, ${VS.length} comparisons, ${BRANDS.length} brand pages, ${SERIES.length} series, ${ARCH_LIST.length} architectures, GPU finder, ${pngs} preview images, ${urls.length} sitemap URLs → dist/ (site: ${SITE}${SUF ? `, link suffix "${SUF}"` : ""})`);
