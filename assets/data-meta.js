/* GPU Atlas — corrections, Intel Arc, extra regional prices, street prices and verification dates.
 * Loaded last. Keep edits here small and dated so the history is easy to follow.
 */
(function () {
  const D = window.GPU_ATLAS;
  const L = D.list;
  const byId = (id) => L.find((g) => g.id === id);

  Object.assign(D.SOURCES, {
    "nv-compare": { t: "NVIDIA — Compare GeForce graphics cards (RTX 50, 40, 30, 20, GTX 16)", u: "https://www.nvidia.com/en-us/geforce/graphics-cards/compare" },
    "nv-10compare": { t: "NVIDIA — Compare 10 Series GPUs", u: "https://www.nvidia.com/en-sg/geforce/products/10series/compare/" },
    "amd-6000qrg": { t: "AMD — Radeon RX 6000 Series quick reference", u: "https://www.amd.com/content/dam/amd/en/documents/partner-hub/radeon/amd-radeon-rx-6000-series-quick-reference-competitive.pdf" },
    "amd-7800xt": { t: "AMD — Radeon RX 7800 XT specifications", u: "https://amd.com/en/products/graphics/desktops/radeon/7000-series/amd-radeon-rx-7800-xt.html" },
    "amd-7600": { t: "AMD — Radeon RX 7600 partner brief", u: "https://www.amd.com/content/dam/amd/en/documents/partner-hub/radeon/amd-radeon-rx-7600-how-to-sell-non-comp.pdf" },
    "amd-7000m": { t: "AMD — Radeon RX 7000 Series laptops quick reference", u: "https://www.amd.com/content/dam/amd/en/documents/partner-hub/radeon/amd-radeon-rx-7000-series-laptops-quick-reference.pdf" },
    "intel-b580": { t: "Intel — Arc B580 specifications", u: "https://www.intel.com/content/www/us/en/products/sku/241598/specifications.html" },
    "th-b580": { t: "Tom's Hardware — Arc B580 and B570 announced", u: "https://tomshardware.com/pc-components/gpus/intel-announces-the-arc-b580-and-arc-b570-gpus" },
    "kg-b570": { t: "KitGuru — Arc B570 review (Arc spec table)", u: "https://www.kitguru.net/components/graphic-cards/dominic-moass/intel-arc-b570-review-ft-asrock/" },
    "ts-b70": { t: "TechSpot — Arc Pro B70 review", u: "https://www.techspot.com/review/3141-intel-arc-b70-pro/?rand=98523" },
    "fps-b70": { t: "The FPS Review — Arc Pro B70 and B65 launched", u: "https://www.thefpsreview.com/?p=149296" },
    "onmsft-b70": { t: "OnMSFT — Arc Pro B70 and B65 details", u: "https://onmsft.com/?p=58199" },
    "th-b50": { t: "Tom's Hardware — Arc Pro B50 and B60 launched", u: "https://www.tomshardware.com/pc-components/gpus/intel-launches-usd299-arc-pro-b50-with-16gb-of-memory-project-battlematrix-workstations-with-24gb-arc-pro-b60-gpus" },
    "eve-b770": { t: "Evetech — what happened to the Arc B770", u: "https://www.evetech.co.za/intel-arc-b770-south-africa/x/3357" },
    "tt-b770": { t: "TweakTown — partners confirm no Arc B770", u: "https://www.tweaktown.com/news/109721/intel-partners-confirm-that-there-still-no-arc-b770-big-battlemage-gpu/index.html" },
    // prices
    "p-5060-in": { t: "FoneArena — RTX 5060 and 5060 Ti India prices", u: "https://www.fonearena.com/blog/451376/nvidia-geforce-rtx-5060-5060-ti-price-india-features.html" },
    "p-5050-eu": { t: "Notebookcheck — RTX 5050 German RRP €259", u: "https://www.notebookcheck.net/Nvidia-confirms-overpriced-GeForce-RTX-5050-for-the-EU.1046386.0.html" },
    "p-9060xt-uk": { t: "OC3D — RX 9060 XT UK MSRPs", u: "https://overclock3d.net/news/gpu-displays/is-amds-msrp-real-amd-rx-9060-xt-pricing-rundown/" },
    "s-pcg": { t: "PC Gamer — Graphics card price watch (retrieved 21 Nov 2026)", u: "https://www.pcgamer.com/cheap-graphics-card-deals-today-uk" },
    "s-pcg-bf": { t: "PC Gamer — Black Friday graphics card deals, best GPU prices in the US and UK (retrieved 27 Nov 2026)", u: "https://www.pcgamer.com/black-friday-graphics-card-deals/" },
    "s-pcg-uk": { t: "PC Gamer — Graphics card price watch, best GPU prices in the UK (updated 1 Dec 2026, retrieved 9 Dec 2026)", u: "https://pcgamer.com/uk/best-graphics-card-deals-today" },
    "s-pcg-us": { t: "PC Gamer — Graphics card price watch, best GPU prices in the US (updated 1 Dec 2026, retrieved 9 Dec 2026)", u: "https://www.pcgamer.com/best-graphics-card-deals-today" },
    "s-pcg-cm": { t: "PC Gamer — Most popular Cyber Monday PC gaming deals, cheapest GPUs (retrieved 1 Dec 2026)", u: "https://www.pcgamer.com/hardware/live/news/most-popular-cyber-monday-deals-2026-live/" },
    "s-th": { t: "Tech Insider — Tom's Hardware GPU price tracker snapshot (3 Nov 2026)", u: "https://tech-insider.org/?p=52610" },
    "s-au": { t: "Glukhov — RTX 5090 and 5080 prices in Australia (29 Oct 2026)", u: "https://www.glukhov.org/ko/hardware/gpu/rtx-5090-price-australia/" },
    "s-ca": { t: "GPU Prix — RTX 5090 price history in Canada (22 Oct 2026)", u: "https://gpuprix.com/gpus/geforce-rtx-5090?show=listings" },
    "s-jp": { t: "BornCity — RTX 5090 prices in Japan (mid-November 2026)", u: "https://borncity.com/news/rtx-5090-in-japan-preis-faellt-um-22-prozent-unter-die-million-yen-marke/" }
  });

  // ---------- Corrections from the official NVIDIA comparison table ----------
  const fix = (id, specs, extra) => { const g = byId(id); if (!g) return; Object.assign(g.specs, specs); if (extra) Object.assign(g, extra); };
  fix("rtx-2080-ti", { boost: 1635, power: 260 }, { priceNote: "Founders Edition: $1,199. NVIDIA lists Founders Edition clocks and power; reference partner cards: 1,545 MHz boost, 250 W, $999." });
  fix("rtx-2080", { boost: 1800, power: 225 }, { priceNote: "Founders Edition: $799. NVIDIA lists Founders Edition clocks and power; reference partner cards: 1,710 MHz boost, 215 W, $699." });
  fix("rtx-2070", { boost: 1710, power: 185 }, { priceNote: "Founders Edition: $599. NVIDIA lists Founders Edition clocks and power; reference partner cards: 1,620 MHz boost, 175 W, $499." });
  const g3050 = byId("rtx-3050"); if (g3050) (g3050.variants = g3050.variants || []).push({ name: "RTX 3050 (OEM)", diff: "Pre-built version with 2,304 CUDA cores, 1,510 MHz base and 1,760 MHz boost." });
  const g1650 = byId("gtx-1650"); if (g1650) (g1650.variants = g1650.variants || []).push({ name: "GTX 1650 (GDDR6)", diff: "Later version with GDDR6: 1,410 MHz base, 1,590 MHz boost." });
  fix("rx-7900m", { powerRange: "130–180 W" });

  // GTX 1630 was missing
  const i1650 = L.indexOf(g1650);
  L.splice(i1650 + 1, 0, {
    id: "gtx-1630", name: "GeForce GTX 1630", seg: "desktop", series: "GTX 16", arch: "Turing", status: "legacy", launch: "2022-06", msrp: null, brand: "NVIDIA",
    specs: { chip: "TU117", process: "TSMC 12FFN", cuda: 512, base: 1740, boost: 1785, mem: 4, memType: "GDDR6", bus: 64, speed: 12, bw: 96, power: 75, pcie: "PCIe 3.0 ×16", noRT: true },
    summary: "Entry Turing card with a 64-bit bus, released in 2022 with no NVIDIA MSRP.", sources: ["nv-compare"], prices: {}
  });

  // ---------- Intel Arc ----------
  const bmg21 = { process: "TSMC N5", transistors: 19.6, die: 272 };
  const acm10 = { process: "TSMC N6", transistors: 21.7, die: 406 };
  function intel(o) { o.brand = "Intel"; o.prices = o.msrp ? { US: o.msrp } : {}; L.push(o); return o; }
  intel({ id: "arc-b770", name: "Intel Arc B770 (unconfirmed)", seg: "desktop", series: "Arc B", arch: "Xe2 (Battlemage)", status: "rumored", launch: "Not announced", msrp: null,
    specs: { chip: "BMG-G31 (reported)" }, summary: "A gaming card on the larger BMG-G31 chip was widely reported but never launched. The chip shipped instead in the Arc Pro B70 and B65 workstation cards in 2026.",
    variants: [{ name: "Reported specification", diff: "32 Xe2 cores, 16 GB GDDR6 on a 256-bit bus, ~300 W." }], sources: ["eve-b770", "tt-b770"] });
  intel({ id: "arc-b580", name: "Intel Arc B580", seg: "desktop", series: "Arc B", arch: "Xe2 (Battlemage)", status: "current", launch: "2024-12-12", msrp: 249,
    specs: Object.assign({ chip: "BMG-G21" }, bmg21, { xe: 20, shaders: 2560, xmx: 160, rtu: 20, gclk: 2670, mem: 12, memType: "GDDR6", bus: 192, speed: 19, bw: 456, power: 190, pcie: "PCIe 4.0 ×8", ai: 233 }),
    summary: "Intel's second-generation gaming card: 12 GB for $249, aimed at 1080p and 1440p. Intel's AI figure is INT8 TOPS.", sources: ["intel-b580", "th-b580"] });
  intel({ id: "arc-b570", name: "Intel Arc B570", seg: "desktop", series: "Arc B", arch: "Xe2 (Battlemage)", status: "current", launch: "2025-01-16", msrp: 219,
    specs: Object.assign({ chip: "BMG-G21" }, bmg21, { xe: 18, shaders: 2304, xmx: 144, rtu: 18, gclk: 2500, mem: 10, memType: "GDDR6", bus: 160, speed: 19, bw: 380, power: 150, pcie: "PCIe 4.0 ×8", ai: 203 }),
    summary: "Cut-down B580 with 10 GB.", sources: ["th-b580", "kg-b570"] });
  intel({ id: "arc-a770", name: "Intel Arc A770", seg: "desktop", series: "Arc A", arch: "Xe-HPG (Alchemist)", status: "previous", launch: "2022-10-12", msrp: 349,
    specs: Object.assign({ chip: "ACM-G10" }, acm10, { xe: 32, shaders: 4096, xmx: 512, rtu: 32, gclk: 2100, mem: 16, memType: "GDDR6", bus: 256, speed: 17.5, bw: 560, power: 225, pcie: "PCIe 4.0 ×16" }),
    summary: "Intel's first-generation flagship.", variants: [{ name: "Arc A770 8 GB", diff: "8 GB at 16 Gbps (512 GB/s); launched at $329." }], priceNote: "16 GB Limited Edition.", sources: ["kg-b570"] });
  intel({ id: "arc-a750", name: "Intel Arc A750", seg: "desktop", series: "Arc A", arch: "Xe-HPG (Alchemist)", status: "previous", launch: "2022-10-12", msrp: 289,
    specs: Object.assign({ chip: "ACM-G10" }, acm10, { xe: 28, shaders: 3584, xmx: 448, rtu: 28, gclk: 2050, mem: 8, memType: "GDDR6", bus: 256, speed: 16, bw: 512, power: 225, pcie: "PCIe 4.0 ×16" }),
    summary: "", sources: ["kg-b570"] });
  intel({ id: "arc-a580", name: "Intel Arc A580", seg: "desktop", series: "Arc A", arch: "Xe-HPG (Alchemist)", status: "previous", launch: "2023-10-10", msrp: 179,
    specs: Object.assign({ chip: "ACM-G10" }, acm10, { xe: 24, shaders: 3072, xmx: 384, rtu: 24, gclk: 1700, mem: 8, memType: "GDDR6", bus: 256, speed: 16, bw: 512, power: 185, pcie: "PCIe 4.0 ×16" }),
    summary: "", sources: ["kg-b570"] });
  intel({ id: "arc-pro-b70", name: "Intel Arc Pro B70", seg: "pro", series: "Arc Pro B", arch: "Xe2 (Battlemage)", status: "current", launch: "2026-03-25", msrp: 949,
    specs: { chip: "BMG-G31", process: "TSMC N5", xe: 32, xmx: 256, rtu: 32, gclk: 2800, mem: 32, memType: "GDDR6", bus: 256, bw: 608, power: 230, powerRange: "160–290 W (partner cards)", ai: 367 },
    summary: "The full BMG-G31 chip as a 32 GB workstation and local-AI card.", sources: ["fps-b70", "onmsft-b70", "ts-b70"] });
  intel({ id: "arc-pro-b65", name: "Intel Arc Pro B65", seg: "pro", series: "Arc Pro B", arch: "Xe2 (Battlemage)", status: "current", launch: "2026-03", msrp: null,
    specs: { chip: "BMG-G31", process: "TSMC N5", xe: 20, xmx: 160, gclk: 2400, mem: 32, memType: "GDDR6", bus: 256, bw: 608, power: 200, ai: 197 },
    summary: "Cut-down BMG-G31 that keeps the full 32 GB and bandwidth, for memory-bound inference.", sources: ["fps-b70", "onmsft-b70"] });
  intel({ id: "arc-pro-b60", name: "Intel Arc Pro B60", seg: "pro", series: "Arc Pro B", arch: "Xe2 (Battlemage)", status: "current", launch: "Q3 2025", msrp: null,
    specs: Object.assign({ chip: "BMG-G21" }, bmg21, { xe: 20, xmx: 160, mem: 24, memType: "GDDR6", bus: 192, bw: 456, ai: 197 }),
    summary: "24 GB card for multi-GPU 'Project Battlematrix' AI workstations.", priceNote: "Intel quoted roughly $500 per card; sold mainly in complete systems.", sources: ["th-b50"] });
  intel({ id: "arc-pro-b50", name: "Intel Arc Pro B50", seg: "pro", series: "Arc Pro B", arch: "Xe2 (Battlemage)", status: "current", launch: "2025-07", msrp: 299,
    specs: { chip: "BMG-G21", process: "TSMC N5", xe: 16, xmx: 128, mem: 16, memType: "GDDR6", bus: 128, bw: 224, power: 70, ai: 170, form: "Low profile, dual slot" },
    summary: "Compact 70 W workstation card with 16 GB.", sources: ["th-b50"] });

  D.SEGMENTS.desktop = "Desktop graphics";
  D.ARCHS.push(
    { brand: "Intel", name: "Xe-HPG (Alchemist)", year: "2022", process: "TSMC N6", namesake: "—", products: "Arc A-series", key: "Intel's first discrete gaming GPUs; XMX matrix engines and AV1 encode." },
    { brand: "Intel", name: "Xe2 (Battlemage)", year: "2024–26", process: "TSMC N5", namesake: "—", products: "Arc B580, B570, Arc Pro B-series", key: "Large per-core gains; 12–32 GB configurations." }
  );
  // ---------- More laptop GPUs (common in budget and mid-range laptops sold in India) ----------
  Object.assign(D.SOURCES, {
    "nv-laptop30": { t: "NVIDIA — Compare GeForce RTX 30 Series laptop GPUs", u: "https://www.nvidia.com/en-us/geforce/laptops/compare/30-series/" },
    "at-2050": { t: "AnandTech — NVIDIA announces GeForce RTX 2050, MX570 and MX550 for laptops", u: "https://anandtech.com/print/17124/nvidia-announces-geforce-rtx-2050-mx570-and-mx550-for-laptops-2022s-entry-level-geforce" },
    "tg-2050": { t: "Tom's Guide — GeForce RTX 2050 laptop GPU specs", u: "https://www.tomsguide.com/news/nvidias-new-geforce-rtx-2050-gpus-are-better-than-they-sound" },
    "tpu-890m": { t: "TechPowerUp GPU database — Radeon 890M", u: "https://techpowerup.com/gpu-specs/radeon-890m.c4224" },
    "pcgh-890m": { t: "PC Games Hardware — Radeon 890M with RDNA 3.5", u: "https://www.pcgameshardware.de/Grafikkarten-Grafikkarte-97980/News/AMD-Radeon-890M-in-Spielen-1449892/" },
    "pcg-b390": { t: "PC Gamer — Intel Core Ultra Series 3 mobile chips and the Arc B390", u: "https://www.pcgamer.com/hardware/processors/intels-new-top-end-core-ultra-series-3-mobile-chips-promise-up-to-77-percent-faster-igpu-gaming-performance-than-lunar-lake-and-come-with-a-whole-host-of-friends" },
    "pcg-b390-test": { t: "PC Gamer — Panther Lake benchmarked: Arc B390 vs Arc 140V", u: "https://www.pcgamer.com/hardware/graphics-cards/fast-feisty-fabulous-ive-benchmarked-intels-new-panther-lake-processor-and-its-dragging-gaming-laptop-performance-out-of-integrated-graphics" },
    "nbc-b390": { t: "Notebookcheck — Arc B390 performance analysis", u: "https://www.notebookcheck.net/Intel-Panther-Lake-Arc-B390-performance-and-efficiency-analysis-Intel-s-new-iGPU-trades-blows-with-the-Nvidia-GeForce-RTX-4050.1212582.0.html" },
    "tt-b390": { t: "TweakTown — Arc B390 has 12 Xe3 cores, 50% more than Arc 140V", u: "https://www.tweaktown.com/news/109547/intels-new-arc-b390-gpu-on-panther-lake-cpus-beats-amd-and-qualcomm-up-to-77-faster-gaming/index.html" }
  });
  const shared = "Shared system memory";
  function lap(o) { o.seg = "laptop"; o.msrp = null; o.prices = {}; L.push(o); return o; }
  const nv30 = (id, name, launch, s, summary, extra) => lap(Object.assign({ id, name, brand: "NVIDIA", series: "RTX 30", arch: "Ampere", status: "previous", launch, specs: Object.assign({ process: "Samsung 8N", memType: "GDDR6" }, s), summary, checked: "2026-12-02", sources: ["nv-laptop30", "nv-laptop-compare"] }, extra || {}));
  nv30("rtx-3080-ti-laptop", "GeForce RTX 3080 Ti Laptop GPU", "Jan 2022", { chip: "GA103", cuda: 7424, mem: 16, bus: 256, boostRange: "1,125–1,590", powerRange: "80–150 W" }, "Top Ampere laptop GPU with 16 GB.");
  nv30("rtx-3080-laptop", "GeForce RTX 3080 Laptop GPU", "Jan 2021", { chip: "GA104", cuda: 6144, mem: 16, bus: 256, boostRange: "1,245–1,710", powerRange: "80–150 W" }, "Full GA104 for laptops; sold with 16 GB or 8 GB.", { variants: [{ name: "RTX 3080 Laptop GPU 8 GB", diff: "Same GPU with 8 GB of GDDR6." }] });
  nv30("rtx-3070-ti-laptop", "GeForce RTX 3070 Ti Laptop GPU", "Jan 2022", { chip: "GA104", cuda: 5888, mem: 8, bus: 256, boostRange: "1,035–1,485", powerRange: "80–125 W" }, "Cut-down GA104 with 8 GB.");
  nv30("rtx-3070-laptop", "GeForce RTX 3070 Laptop GPU", "Jan 2021", { chip: "GA104", cuda: 5120, mem: 8, bus: 256, boostRange: "1,290–1,620", powerRange: "80–125 W" }, "Mid-range Ampere laptop GPU with 8 GB.");
  nv30("rtx-3060-laptop", "GeForce RTX 3060 Laptop GPU", "Jan 2021", { chip: "GA106", cuda: 3840, mem: 6, bus: 192, boostRange: "1,283–1,703", powerRange: "60–115 W" }, "Popular mid-range laptop GPU with 6 GB. Still found in discounted laptops.");
  nv30("rtx-3050-ti-laptop", "GeForce RTX 3050 Ti Laptop GPU", "May 2021", { chip: "GA107", cuda: 2560, mem: 4, bus: 128, boostRange: "1,035–1,695", powerRange: "35–80 W" }, "Entry Ampere laptop GPU with only 4 GB, which limits newer games.");
  nv30("rtx-3050-laptop", "GeForce RTX 3050 Laptop GPU", "May 2021", { chip: "GA107", cuda: 2048, mem: 4, bus: 128, boostRange: "990–1,740", powerRange: "35–80 W" }, "Budget laptop GPU still common in India. Check which version a laptop has: the 6 GB model is faster.",
    { variants: [{ name: "RTX 3050 6GB Laptop GPU", diff: "2,560 CUDA cores and 6 GB on a 96-bit bus (2023 refresh). NVIDIA lists the RTX 3050 laptop family as 2,048–2,560 CUDA cores and 4 or 6 GB." }] });
  lap({ id: "rtx-2050-laptop", name: "GeForce RTX 2050 Laptop GPU", brand: "NVIDIA", series: "RTX 20", arch: "Ampere", status: "previous", launch: "Dec 2021",
    specs: { chip: "GA107", process: "Samsung 8N", cuda: 2048, mem: 4, memType: "GDDR6", bus: 64, powerRange: "30–45 W" },
    summary: "Despite the RTX 20 name it uses an Ampere chip, with a narrow 64-bit memory bus. Found in budget laptops; best for light 1080p gaming.", sources: ["at-2050", "tg-2050"] });
  lap({ id: "radeon-890m", name: "Radeon 890M (integrated)", brand: "AMD", series: "Radeon 800M", arch: "RDNA 3.5", status: "current", launch: "2024-07",
    specs: { chip: "Strix Point (Ryzen AI 9 HX 370)", process: "TSMC 4 nm", cu: 16, sp: 1024, boost: 2900, memType: shared },
    buyQ: "Ryzen AI 9 HX 370 laptop", summary: "AMD's integrated graphics in Ryzen AI 300 laptops. No separate graphics memory: it shares the laptop's RAM, so fast dual-channel memory matters.", sources: ["tpu-890m", "pcgh-890m"] });
  lap({ id: "arc-140v", name: "Intel Arc 140V (integrated)", brand: "Intel", series: "Arc integrated", arch: "Xe2 (Battlemage)", status: "previous", launch: "2024-09",
    specs: { chip: "Lunar Lake (Core Ultra 200V)", xe: 8, memType: shared }, buyQ: "Core Ultra 7 258V laptop",
    summary: "Integrated graphics in Core Ultra 200V (Lunar Lake) thin-and-light laptops, with 8 Xe2 cores.", sources: ["tt-b390", "pcg-b390-test"] });
  lap({ id: "arc-b390", name: "Intel Arc B390 (integrated)", brand: "Intel", series: "Arc integrated", arch: "Xe3 (Panther Lake)", status: "current", launch: "2026-01",
    specs: { chip: "Panther Lake (Core Ultra X9 388H, X7 368H, X7 358H)", xe: 12, rtu: 12, l2: 16, memType: shared }, buyQ: "Core Ultra X7 358H laptop",
    summary: "Intel's fastest integrated graphics, with 12 Xe3 cores, in Core Ultra Series 3 'X' processors. Reviewers measured it close to an entry RTX 4050 laptop GPU in some tests.",
    variants: [{ name: "Arc B370", diff: "10 Xe3 cores, in the Core Ultra 5 338H." }], sources: ["pcg-b390", "nbc-b390", "tt-b390"] });
  D.ARCHS.push({ brand: "Intel", name: "Xe3 (Panther Lake)", year: "2026", process: "—", namesake: "—", products: "Arc B390 and B370 integrated graphics", key: "Six Xe-cores per render slice, larger L2 cache; big gains for integrated graphics." });

  D.GLOSSARY.push(["Xe-cores and XMX (Intel)", "Intel groups its shader ALUs into Xe-cores of 128; XMX engines are its matrix units for AI and XeSS. Intel quotes AI throughput as INT8 TOPS."]);

  // ---------- Additional official regional launch prices ----------
  const addP = (id, p, src, note) => { const g = byId(id); if (!g) return; Object.assign(g.prices, p); g.sources = (g.sources || []).concat(src.filter((s) => !(g.sources || []).includes(s))); if (note) g.regionNote = (g.regionNote ? g.regionNote + " " : "") + note; };
  addP("rtx-5060", { IN: 33000 }, ["p-5060-in"]);
  addP("rtx-5060-ti", { IN: 42000 }, ["p-5060-in"], "India price is the starting price for the 8 GB version.");
  addP("rtx-5050", { EU: 259 }, ["p-5050-eu"]);
  addP("rx-9060-xt", { GB: 314.99 }, ["p-9060xt-uk"], "The 8 GB version launched at £269.99 in the UK.");

  // ---------- Reported street prices (dated snapshots) ----------
  // Lowest new-card price reported by the named source on the given date. Not live.
  const S = {
    "rtx-5090": [["US", 6500, "2026-12-01", "s-pcg-cm"], ["AU", 12249, "2026-10-29", "s-au", "Average of cheapest in-stock listings"], ["CA", 10101, "2026-10-22", "s-ca", "Lowest tracked listing"], ["JP", 999800, "2026-11-15", "s-jp", "Akihabara listing, mid-November"]],
    "rtx-5080": [["US", 2120, "2026-12-01", "s-pcg-cm"], ["GB", 1640, "2026-12-01", "s-pcg-uk"], ["AU", 2832, "2026-10-29", "s-au", "Average of cheapest in-stock listings"]],
    "rtx-5070-ti": [["US", 1413, "2026-12-01", "s-pcg-cm"], ["GB", 1318, "2026-12-01", "s-pcg-uk"]],
    "rtx-5070": [["US", 950, "2026-12-01", "s-pcg-us"], ["GB", 770, "2026-12-01", "s-pcg-uk"]],
    "rtx-5060-ti": [["US", 780, "2026-12-01", "s-pcg-cm", "16 GB"], ["GB", 729, "2026-12-01", "s-pcg-uk", "16 GB"]],
    "rtx-5060": [["US", 440, "2026-12-01", "s-pcg-cm"], ["GB", 425, "2026-12-01", "s-pcg-uk"]],
    "rtx-5050": [["US", 399, "2026-12-01", "s-pcg-cm"], ["GB", 380, "2026-12-01", "s-pcg-uk"]],
    "rx-9070-xt": [["US", 980, "2026-12-01", "s-pcg-cm"], ["GB", 890, "2026-12-01", "s-pcg-uk"]],
    "rx-9070": [["US", 900, "2026-12-01", "s-pcg-cm"], ["GB", 876, "2026-12-01", "s-pcg-uk"]],
    "rx-9070-gre": [["US", 700, "2026-12-01", "s-pcg-cm"], ["GB", 695, "2026-12-01", "s-pcg-uk"]],
    "rx-9060-xt": [["US", 710, "2026-12-01", "s-pcg-us", "16 GB"], ["GB", 650, "2026-12-01", "s-pcg-uk", "16 GB"]],
    "rx-7600": [["US", 389, "2026-11-03", "s-th"]],
    "arc-b580": [["GB", 500, "2026-12-01", "s-pcg-uk"]],
    "arc-b570": [["GB", 350, "2026-12-01", "s-pcg-uk"]]
  };
  Object.entries(S).forEach(([id, rows]) => {
    const g = byId(id); if (!g) return;
    g.street = rows.map(([c, v, date, src, note]) => ({ c, v, date, src, note }));
    rows.forEach((r) => { if (!g.sources.includes(r[3])) g.sources.push(r[3]); });
  });

  // ---------- India street prices: weekly snapshots (newest last) ----------
  // Each week, append one entry: { checked: "YYYY-MM-DD", prices: {...} } (older monthly entries also carry month). Values: lowest new-card listing on GPUPrix India on the date shown.
  // s = GPUPrix page slug; oos = cheapest listing was out of stock (kept for history, excluded from picks).
  D.IN_HISTORY = [
    { month: "2026-11", checked: "2026-11-29", prices: {
      "rtx-5090": { v: 845000, d: "2026-11-29", s: "geforce-rtx-5090", note: "Listings vary widely; check the retailer" },
      "rtx-5080": { v: 233809, d: "2026-11-29", s: "geforce-rtx-5080" },
      "rtx-5070-ti": { v: 169500, d: "2026-11-29", s: "geforce-rtx-5070-ti" },
      "rtx-5070": { v: 108000, d: "2026-11-29", s: "geforce-rtx-5070" },
      "rtx-5060-ti": { v: 99600, d: "2026-11-29", s: "geforce-rtx-5060-ti-16gb", note: "16 GB. The 8 GB version was ₹61,900." },
      "rtx-5060": { v: 55900, d: "2026-11-28", s: "geforce-rtx-5060" },
      "rtx-5050": { v: 49000, d: "2026-11-28", s: "geforce-rtx-5050" },
      "rx-9070-xt": { v: 107500, d: "2026-11-29", s: "radeon-rx-9070-xt" },
      "rx-9070": { v: 89900, d: "2026-11-29", s: "radeon-rx-9070" },
      "rx-9070-gre": { v: 69950, d: "2026-11-29", s: "radeon-rx-9070-gre", note: "Stock was patchy; check the retailer" },
      "rx-9060-xt": { v: 56319, d: "2026-11-28", s: "radeon-rx-9060-xt-16gb", note: "16 GB. The 8 GB version was ₹58,999." },
      "arc-b580": { v: 37895, d: "2026-11-29", s: "arc-b580", note: "Out of stock at this price", oos: true },
      "arc-b570": { v: 39990, d: "2026-11-23", s: "arc-b570" }
    } },
    { month: "2026-12", checked: "2026-12-01", prices: {
      "rtx-5090": { v: 845000, d: "2026-12-08", s: "geforce-rtx-5090", note: "Listings vary widely; check the retailer" },
      "rtx-5080": { v: 233809, d: "2026-11-30", s: "geforce-rtx-5080" },
      "rtx-5070-ti": { v: 169500, d: "2026-11-30", s: "geforce-rtx-5070-ti" },
      "rtx-5070": { v: 108000, d: "2026-11-30", s: "geforce-rtx-5070" },
      "rtx-5060-ti": { v: 99600, d: "2026-12-01", s: "geforce-rtx-5060-ti-16gb", note: "The 8 GB version was ₹61,900." },
      "rtx-5060": { v: 55900, d: "2026-12-08", s: "geforce-rtx-5060" },
      "rtx-5050": { v: 49000, d: "2026-11-29", s: "geforce-rtx-5050" },
      "rx-9070-xt": { v: 107500, d: "2026-11-30", s: "radeon-rx-9070-xt" },
      "rx-9070": { v: 89900, d: "2026-11-29", s: "radeon-rx-9070" },
      "rx-9070-gre": { v: 69950, d: "2026-12-01", s: "radeon-rx-9070-gre", note: "Out of stock at this price; in stock from ₹84,900", oos: true },
      "rx-9060-xt": { v: 56319, d: "2026-12-01", s: "radeon-rx-9060-xt-16gb" },
      "arc-b580": { v: 37895, d: "2026-12-01", s: "arc-b580", note: "Out of stock at this price", oos: true },
      "arc-b570": { v: 39990, d: "2026-11-29", s: "arc-b570" }
    } },
    { checked: "2026-12-14", prices: {
      "rtx-5090": { v: 999900, d: "2026-12-13", s: "geforce-rtx-5090", note: "Listings vary widely; check the retailer" },
      "rtx-5080": { v: 233809, d: "2026-12-13", s: "geforce-rtx-5080" },
      "rtx-5070-ti": { v: 169500, d: "2026-12-13", s: "geforce-rtx-5070-ti" },
      "rtx-5070": { v: 102909, d: "2026-12-13", s: "geforce-rtx-5070" },
      "rtx-5060-ti": { v: 44876, d: "2026-12-13", s: "geforce-rtx-5060-ti-16gb", note: "Amazon listing; check the seller. Other in-stock cards from ₹1,04,750." },
      "rtx-5060": { v: 55900, d: "2026-12-13", s: "geforce-rtx-5060" },
      "rtx-5050": { v: 49000, d: "2026-12-12", s: "geforce-rtx-5050" },
      "rx-9070-xt": { v: 107500, d: "2026-12-13", s: "radeon-rx-9070-xt" },
      "rx-9070": { v: 89900, d: "2026-12-13", s: "radeon-rx-9070" },
      "rx-9070-gre": { v: 69950, d: "2026-12-13", s: "radeon-rx-9070-gre", note: "Stock was patchy; check the retailer" },
      "rx-9060-xt": { v: 56319, d: "2026-12-13", s: "radeon-rx-9060-xt-16gb" },
      "arc-b580": { v: 37895, d: "2026-12-12", s: "arc-b580", note: "Out of stock at this price", oos: true },
      "arc-b570": { v: 39990, d: "2026-11-29", s: "arc-b570" },
      "rx-7600": { v: 39999, d: "2026-12-13", s: "radeon-rx-7600" }
    } }
  ];
  // ---------- Your own price checks (data/india-prices.csv, loaded as window.GPU_ATLAS_OWN_PRICES by the build) ----------
  // A check date from your CSV is added as its own snapshot (or merged into a snapshot of the same date).
  // Cards you didn't check that day keep their previous row and its old date, never an estimate.
  (function () {
    const OWN = window.GPU_ATLAS_OWN_PRICES;
    if (!OWN || !OWN.snapshots || !OWN.snapshots.length) return;
    OWN.snapshots.forEach((snap) => {
      const same = D.IN_HISTORY.find((x) => x.checked === snap.checked);
      if (same) { Object.assign(same.prices, snap.prices); same.own = true; same.shops = Object.assign(same.shops || {}, snap.shops); }
      else D.IN_HISTORY.push({ checked: snap.checked, prices: Object.assign({}, snap.prices), own: true, shops: snap.shops });
    });
    D.IN_HISTORY.sort((a, b) => (a.checked < b.checked ? -1 : a.checked > b.checked ? 1 : 0));
    for (let i = 1; i < D.IN_HISTORY.length; i++) {
      const prev = D.IN_HISTORY[i - 1].prices, cur = D.IN_HISTORY[i].prices;
      Object.keys(prev).forEach((id) => { if (!cur[id]) cur[id] = Object.assign({}, prev[id], { carried: true }); });
    }
  })();
  (function () {
    const latest = D.IN_HISTORY[D.IN_HISTORY.length - 1];
    Object.entries(latest.prices).forEach(([id, r]) => {
      const g = byId(id); if (!g) return;
      const key = "s-gpx-" + id;
      D.SOURCES[key] = r.url ? { t: `${r.shop} — ${g.name} listing (checked ${r.d})`, u: r.url } : { t: `GPUPrix India — ${g.name} price tracker (retrieved ${r.d})`, u: `https://gpuprix.com/india/gpus/${r.s}` };
      g.street = (g.street || []).filter((x) => x.c !== "IN");
      g.street.unshift({ c: "IN", v: r.v, date: r.d, src: key, note: r.note, oos: !!r.oos });
      if (!g.sources.includes(key)) g.sources.push(key);
    });
  })();
  // ---------- Reported prices for products without an official launch price (used by the price rankings) ----------
  // kind says exactly what the figure is. Never an estimate: every value is stated by the linked source.
  Object.assign(D.SOURCES, {
    "nv-mkt-6000": { t: "NVIDIA Marketplace — RTX PRO 6000 Blackwell Workstation Edition, $16,000 (retrieved 2 Dec 2026)", u: "https://marketplace.nvidia.com/en-us/enterprise/laptops-workstations/nvidia-rtx-pro-6000-blackwell-workstation-edition/" },
    "th-pro-list": { t: "Tom's Hardware — RTX PRO Blackwell listed prices at launch (22 Mar 2025)", u: "https://www.tomshardware.com/pc-components/gpus/nvidia-rtx-pro-6000-blackwell-gpu-is-listed-for-usd8-565-at-us-retailer-26-percent-more-expensive-than-the-last-gen-rtx-6000-ada" },
    "phx-pro": { t: "Phoronix — RTX PRO Blackwell review with retail prices (2026)", u: "https://www.phoronix.com/review/nvidia-rtx-pro-blackwell" },
    "tpu-b65": { t: "TechPowerUp — Arc Pro B65 available in the US for $910 (24 Jun 2026)", u: "https://www.techpowerup.com/350251/intel-arc-pro-b65-now-available-in-us-for-usd-910" },
    "phx-fw": { t: "Phoronix — Framework Desktop prices, Ryzen AI Max+ 395 128 GB at $3,449 (30 Sep 2026)", u: "https://www.phoronix.com/news/Framework-Desktop-Gorgon-Halo" },
    "fa-studio": { t: "FoneArena — Mac Studio with M5 Max and M5 Ultra, India and US prices", u: "https://www.fonearena.com/blog/490514/apple-mac-studio-2026-price-features.html" },
    "tt-studio": { t: "TelecomTalk — Mac Studio M5 Ultra base configuration (96 GB)", u: "https://telecomtalk.info/mac-studio-with-m5-max-m5-ultra-launched-in-india/1011206/" },
    "fa-mbp": { t: "FoneArena — MacBook Pro with M5 Pro and M5 Max, India prices by configuration", u: "https://www.fonearena.com/blog/476702/apple-macbook-pro-2026-m5-pro-m5-max-price-india-features.html" }
  });
  D.LIST_PRICES = {
    "rtx-pro-6000": { v: 16000, d: "2026-12-02", src: "nv-mkt-6000", kind: "NVIDIA Marketplace price", was: 8565, wasSrc: "th-pro-list" },
    "rtx-pro-5000": { v: 4569, d: "2025-03-22", src: "th-pro-list", kind: "Retail listing at launch" },
    "rtx-pro-4500": { v: 2623, d: "2025-03-22", src: "th-pro-list", kind: "Retail listing at launch" },
    "rtx-pro-4000": { v: 1546, d: "2025-03-22", src: "th-pro-list", kind: "Retail listing at launch" },
    "rtx-pro-2000": { v: 999, d: "2026-05", src: "phx-pro", kind: "Approximate retail price" },
    "arc-pro-b65": { v: 910, d: "2026-06-24", src: "tpu-b65", kind: "Retail price" },
    "arc-pro-b60": { v: 500, d: "2025-05", src: "th-b50", kind: "Intel's per-card price" }
  };
  D.SYSTEM_PRICES = [
    { id: "dgx-spark", name: "NVIDIA DGX Spark", mem: 128, US: 3999, kind: "Launch price" },
    { id: "ryzen-ai-max-395", name: "Framework Desktop, Ryzen AI Max+ 395, 128 GB", mem: 128, US: 3449, d: "2026-09-30", src: "phx-fw", kind: "Price in Sep 2026 (launched at $1,999)" },
    { id: "apple-m5-max", name: "Mac Studio with M5 Max (starting configuration)", US: 2499, IN: 279900, src: "fa-studio", kind: "Apple starting price" },
    { id: "apple-m5-ultra", name: "Mac Studio with M5 Ultra (starting configuration, 96 GB)", mem: 96, US: 5499, IN: 629900, src: "fa-studio", src2: "tt-studio", kind: "Apple starting price" },
    { id: "apple-m5-pro", name: "MacBook Pro 14-inch with M5 Pro (24 GB, March 2026 model)", mem: 24, IN: 249900, src: "fa-mbp", kind: "Apple India price" },
    { id: "apple-m5-max", name: "MacBook Pro 16-inch with M5 Max (36 GB, March 2026 model)", mem: 36, IN: 429900, src: "fa-mbp", kind: "Apple India price" }
  ];

  // ---------- Prices by country (for the country ranking) ----------
  // Lowest new-card price per country from GPUPrix's per-country lists, checked on `checked`.
  // India comes from D.IN_HISTORY (same tracker). Exchange rates: ECB euro reference rates.
  Object.assign(D.SOURCES, {
    "ecb-fx": { t: "European Central Bank — euro foreign exchange reference rates, 1 December 2026", u: "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html" }
  });
  D.COUNTRY_PRICES = {
    checked: "2026-12-03",
    fx: { date: "2026-12-01", src: "ecb-fx", perEUR: { USD: 1.0907, EUR: 1, GBP: 0.83543, JPY: 174.37, AUD: 1.6403, CAD: 1.5550, INR: 100.8933 } },
    // Standard sales tax already included in shelf prices (US and Canadian prices exclude sales tax; it's added at checkout).
    vat: { US: 0, CA: 0, DE: 0.19, GB: 0.20, JP: 0.10, AU: 0.10, IN: 0.18 },
    countries: [
      { cc: "US", name: "United States", cur: "USD", locale: "en-US", src: "https://gpuprix.com/us/best-gpu-by-vram", taxNote: "Before sales tax (0–10% by state)" },
      { cc: "DE", name: "Germany", cur: "EUR", locale: "de-DE", src: "https://gpuprix.com/germany/best-gpu-by-vram", taxNote: "Includes 19% VAT" },
      { cc: "GB", name: "United Kingdom", cur: "GBP", locale: "en-GB", src: "https://gpuprix.com/uk/best-gpu-by-vram", taxNote: "Includes 20% VAT" },
      { cc: "JP", name: "Japan", cur: "JPY", locale: "ja-JP", src: "https://gpuprix.com/japan/best-gpu-by-vram", taxNote: "Includes 10% consumption tax" },
      { cc: "AU", name: "Australia", cur: "AUD", locale: "en-AU", src: "https://gpuprix.com/australia/best-gpu-by-vram", taxNote: "Includes 10% GST" },
      { cc: "CA", name: "Canada", cur: "CAD", locale: "en-CA", src: "https://gpuprix.com/best-gpu-by-vram", taxNote: "Before GST/HST (5–15% by province)" },
      { cc: "IN", name: "India", cur: "INR", locale: "en-IN", src: "https://gpuprix.com/india/gpus", taxNote: "Includes 18% GST" }
    ],
    prices: {
      "rtx-5060":    { US: 450,  DE: 419,  GB: 375,  AU: 652,  CA: 640 },
      "rtx-5070":    { US: 800,  DE: 764,  GB: 795,  JP: 150485, AU: 1349, CA: 1206 },
      "rtx-5070-ti": { US: 1400, DE: 1167, GB: 1280, JP: 237402, AU: 1899, CA: 1980 },
      "rtx-5080":    { US: 2332, DE: 1513, GB: 1590, JP: 339801, AU: 2999, CA: 2200 },
      "rx-9070-xt":  { US: 960,  DE: 772,  GB: 862,  JP: 162800, AU: 1299, CA: 1300 }
    },
    notes: { JP: "No reliable RTX 5060 listing in Japan this month (the cheapest match was an accessory), so Japan is compared on four cards." }
  };

  // ---------- Buying abroad: Indian baggage rules and tourist tax refunds (checked 18 Dec 2026) ----------
  Object.assign(D.SOURCES, {
    "pib-bag26": { t: "PIB — Baggage Rules, 2026 notified: free allowance raised to ₹75,000 (2 Feb 2026)", u: "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2222384&reg=3&lang=1" },
    "ref-bag26": { t: "Baggage Rules, 2026 — full text (Rule 5, free allowance; no pooling)", u: "https://www.referencer.in/Baggage_Rules/Baggage_Rules_2026.aspx" },
    "cbic-pax": { t: "CBIC — Customs clearance of passengers at a glance (baggage duty 38.5%)", u: "https://www.cbic.gov.in/resources/htdocs-cbec/customs_clearance_of_passengers_at_a_glance.pdf" },
    "zoll-tf": { t: "German Customs — tax-free shopping for non-EU travellers", u: "https://zoll.de/EN/Private-individuals/Travel/Leaving-Germany/Tax-free-shopping/tax-free-shopping.html" },
    "jp-tf": { t: "japan-guide.com — tax-free shopping changes from 1 November 2026", u: "https://www.japan-guide.com/news/tax-free-shopping.html" },
    "ato-trs": { t: "Australian Taxation Office — Tourist Refund Scheme", u: "https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst/in-detail/rules-for-specific-transactions/international-transactions/gst-free-sales-to-travellers-departing-australia/tourist-refund-scheme" },
    "vl-vat": { t: "Visit London — no VAT refund on goods taken home in luggage", u: "https://www.visitlondon.com/traveller-information/essential-information/money/tax-free" },
    "sti-us": { t: "Sales Tax Institute — foreign visitors and US sales tax refunds", u: "https://www.salestaxinstitute.com/sales_tax_faqs/foreign_visitor_sales_tax_refund" },
    "ca-2007": { t: "Government of Canada — Visitor Rebate Program replaced (2007)", u: "https://www.canada.ca/en/news/archive/2007/06/canada-new-government-rolls-out-welcome-mat-foreign-tourists.html" }
  });
  D.CUSTOMS = {
    checked: "2026-12-18",
    allowance: 75000, allowanceSrc: ["pib-bag26", "ref-bag26"], since: "2026-02-02",
    rate: 0.385, altRate: 0.35, rateSrc: "cbic-pax",
    // Tourist tax refund for an Indian visitor carrying goods home. Refund operators usually keep a fee, so these are upper limits.
    refund: { DE: { ok: true, src: "zoll-tf" }, JP: { ok: true, src: "jp-tf" }, AU: { ok: true, src: "ato-trs" }, GB: { ok: false, src: "vl-vat" }, US: { ok: false, src: "sti-us" }, CA: { ok: false, src: "ca-2007" } }
  };

  // Byline for news posts (content/news/*.md) that don't name an author.
  D.AUTHOR = "Gaurav Kumar";

  // Email alerts: set to the Buttondown username once the newsletter exists (empty = hide the signup form).
  D.NEWSLETTER = "";
  // View counter: set to the GoatCounter site code (e.g. "gpuatlas" for gpuatlas.goatcounter.com). Empty = no counting at all.
  D.GOATCOUNTER = "";

  // ---------- Verification status ----------
  // "checked": date the core specs were last compared against an official vendor page or a sourced spec table.
  const CHECKED = "2026-11-21";
  const verifiedSeries = new Set(["RTX 50", "RTX 40", "RTX 30", "RTX 20", "GTX 16", "GTX 10", "RX 9000", "RX 7000", "RX 6000", "RX 7000M", "Radeon AI PRO",
    "Instinct MI400", "Instinct MI350", "Instinct MI300", "Vera Rubin", "Blackwell Ultra", "Blackwell", "Rubin Ultra", "Feynman", "RTX PRO Blackwell", "RTX PRO Blackwell Laptop",
    "RTX Spark", "DGX", "Jetson Thor", "Ryzen AI Max", "Arc B", "Arc A", "Arc Pro B"]);
  const unverifiedIds = new Set(["titan-xp", "gt-1030", "rtx-6700", "rx-7800m", "gb200-nvl72", "dgx-station", "rx-6700-xt", "rx-6750-xt", "rx-6650-xt", "rx-6950-xt"]);
  const partial = { "gtx-1080-ti": 1, "gtx-1080": 1, "gtx-1070-ti": 1, "gtx-1070": 1, "gtx-1060-6gb": 1, "gtx-1050-ti": 1, "gtx-1050": 1 };
  // sources used for each verified family
  const famSrc = { "RTX 50": "nv-compare", "RTX 40": "nv-compare", "RTX 30": "nv-compare", "RTX 20": "nv-compare", "GTX 16": "nv-compare", "GTX 10": "nv-10compare", "RX 6000": "amd-6000qrg", "RX 7000M": "amd-7000m" };
  L.forEach((g) => {
    if (verifiedSeries.has(g.series) && !unverifiedIds.has(g.id) && g.seg !== "laptop" || ["rtx-5090-laptop", "rtx-5080-laptop", "rtx-5070-ti-laptop", "rtx-5070-laptop", "rtx-5060-laptop", "rtx-5050-laptop"].includes(g.id) || (g.series === "RX 7000M" && g.id !== "rx-7800m")) {
      g.checked = CHECKED;
      if (partial[g.id]) g.checkNote = "Core count and clocks checked against NVIDIA's 10-series comparison; other values from launch specifications.";
      const fs = famSrc[g.series]; if (fs && !g.sources.includes(fs)) g.sources.unshift(fs);
    }
    if (g.id === "rx-7800-xt" && !g.sources.includes("amd-7800xt")) g.sources.unshift("amd-7800xt");
    if (g.id === "rx-7600" && !g.sources.includes("amd-7600")) g.sources.unshift("amd-7600");
  });

  // ---------- Second verification pass (21 Nov 2026): the 40 products not covered above ----------
  Object.assign(D.SOURCES, {
    "nv-laptop-compare": { t: "NVIDIA — Compare gaming laptop GPUs (RTX 40 Series laptop table)", u: "https://www.nvidia.com/en-eu/geforce/laptops/compare/" },
    "nv-rtx6000ada": { t: "NVIDIA — RTX 6000 Ada Generation specifications", u: "https://nvidia.com/en-us/products/workstations/rtx-6000" },
    "nv-rtx4500ada-ds": { t: "NVIDIA — RTX 4500 Ada Generation datasheet", u: "https://www.nvidia.com/content/dam/en-zz/Solutions/products/workstations/nvidia-rtx-4500-datasheet.pdf" },
    "ada-pro-table": { t: "Bechtle — NVIDIA RTX Ada workstation lineup table", u: "https://www.bechtle.com/de-en/brand/nvidia/ada-lovelace-gpus" },
    "cgc-ada-pro": { t: "CG Channel — NVIDIA unveils RTX 4000, 4500 and 5000 Ada", u: "https://www.cgchannel.com/2023/08/nvidia-unveils-rtx-4000-4500-and-5000-workstation-gpus" },
    "ck-ada-pro": { t: "Caseking — RTX Ada graphics cards (power and form factor)", u: "https://www.caseking.de/en/pc-components/graphics-cards/nvidia/rtx-pro/rtx-pro-ada-lovelace" },
    "nv-h100": { t: "NVIDIA — H100 specifications", u: "https://www.nvidia.com/en-us/data-center/h100/" },
    "nv-h200": { t: "NVIDIA — H200 specifications", u: "https://www.nvidia.com/h200" },
    "nv-gh200-ds": { t: "NVIDIA — GH200 Grace Hopper Superchip datasheet", u: "https://dam-cdn.nvd.orangelogic.com/AssetLink/tkno03fa645gb7f33w60rf200d330420.pdf" },
    "nv-l40s": { t: "NVIDIA — L40S specifications", u: "https://www.nvidia.com/en-eu/data-center/l40s/" },
    "nv-l4": { t: "NVIDIA — L4 specifications", u: "https://www.nvidia.com/en-zz/data-center/l4/" },
    "smc-a100": { t: "Supermicro — L40S / A100 / H100 NVL comparison datasheet", u: "https://www.supermicro.com/datasheet/datasheet_NVIDIA_L40S_Systems.pdf" },
    "nv-v100-ds": { t: "NVIDIA — V100 datasheet", u: "https://images.nvidia.com/content/technologies/volta/pdf/tesla-volta-v100-datasheet.pdf" },
    "nv-jetson-orin": { t: "NVIDIA — Jetson Orin modules and developer kits", u: "https://www.nvidia.com/en-us/autonomous-machines/embedded-systems/jetson-agx-orin/" },
    "nv-gt1030": { t: "NVIDIA — GeForce GT 1030 specifications", u: "https://www.nvidia.com/en-us/geforce/graphics-cards/gt-1030/specifications/" },
    "pny-gt1030": { t: "PNY — GeForce GT 1030 product sheet", u: "https://www.pny.com/file%20library/company/support/product%20brochures/geforce%20graphics/portuguese/pny-nvidia-geforce-gt-1030.pdf" },
    "at-titanxp": { t: "AnandTech — NVIDIA announces Titan Xp", u: "https://www.anandtech.com/show/11253" },
    "amd-7800m": { t: "AMD — Radeon RX 7800M specifications", u: "https://www.amd.com/en/products/graphics/laptops/radeon/7000-series/amd-radeon-rx-7800m.html" },
    "amd-6x50": { t: "AMD — Press release: Radeon RX 6950 XT, 6750 XT and 6650 XT", u: "https://ir.amd.com/news-events/press-releases/detail/1064/amd-announces-three-new-radeon-rx-6000-series-graphics" },
    "kg-6x50": { t: "KitGuru — RX 6950 XT, 6750 XT and 6650 XT review (RX 6000 spec table)", u: "https://www.kitguru.net/components/graphic-cards/dominic-moass/amd-rx-6950-xt-6750-xt-6650-xt-review-ft-sapphire/all/1" },
    "th-5700": { t: "Tom's Hardware — AMD announces Radeon RX 5700 XT and RX 5700", u: "https://www.tomshardware.com/news/amd-navi-radeon_rx_5700_xt-rx_5700-details,39608.html" },
    "amd-5600": { t: "AMD — Press release: Radeon RX 5600 series", u: "https://www.amd.com/en/newsroom/press-releases/2020-1-6-amd-unveils-four-new-desktop-and-mobile-gpus-incl.html" },
    "at-5600": { t: "AnandTech — AMD announces Radeon RX 5600 series (RX 5000 spec table)", u: "https://www.anandtech.com/show/15298" },
    "amd-w7900-ds": { t: "AMD — Radeon PRO W7900 datasheet", u: "https://www.amd.com/content/dam/amd/en/documents/products/graphics/workstation/radeon-pro-w7900-datasheet.pdf" },
    "amd-w7800-ds": { t: "AMD — Radeon PRO W7800 datasheet", u: "https://www.amd.com/content/dam/amd/en/documents/products/graphics/workstation/radeon-pro-w7800-datasheet.pdf" },
    "amd-w7700-ds": { t: "AMD — Radeon PRO W7700 datasheet", u: "https://www.amd.com/content/dam/amd/en/documents/products/graphics/workstation/radeon-pro-w7700-datasheet.pdf" },
    "amd-w7600-ds": { t: "AMD — Radeon PRO W7600 datasheet", u: "https://www.amd.com/content/dam/amd/en/documents/products/graphics/workstation/radeon-pro-w7600-datasheet.pdf" },
  });

  const edit = (id, f) => { const g = byId(id); if (g) f(g, g.specs); };
  // RTX 40 laptops: NVIDIA's table matches; add the official boost-clock ranges.
  const lpBoost = { "rtx-4090-laptop": "1455–2040", "rtx-4080-laptop": "1350–2280", "rtx-4070-laptop": "1230–2175", "rtx-4060-laptop": "1470–2370", "rtx-4050-laptop": "1605–2370" };
  Object.entries(lpBoost).forEach(([id, r]) => edit(id, (g, s) => { s.boostRange = r; }));
  // RX 5600 XT: AMD's launch specification was 12 Gbps / 1560 MHz; the 14 Gbps BIOS is a variant.
  edit("rx-5600-xt", (g, s) => {
    s.speed = 12; s.bw = 288; s.boost = 1560;
    g.variants = [{ name: "Updated-BIOS cards", diff: "Most partner cards shipped with a launch-week BIOS raising memory to 14 Gbps (336 GB/s) and clocks above AMD's reference figures." }];
  });
  edit("rx-5500-xt", (g, s) => { s.boost = 1845; });
  edit("rx-7800m", (g, s) => { s.gclk = 2145; });
  // Titan Xp: NVIDIA published only the boost clock; drop the unofficial base clock.
  edit("titan-xp", (g, s) => { delete s.base; s.bw = 547.7; });
  // L4: NVIDIA does not publish a CUDA core count; third-party figures disagree, so leave it blank.
  edit("l4", (g, s) => { delete s.cuda; g.checkNote = "NVIDIA does not publish a CUDA core count for L4, so none is shown."; });
  edit("gh200", (g, s) => { s.bw = 4900; g.checkNote = "Bandwidth is for the 144 GB HBM3e version; the 96 GB HBM3 version is up to 4 TB/s."; s.power = "450–1000 W configurable (CPU + GPU + memory)"; });
  edit("gb200-nvl72", (g, s) => { s.gpus = "72 Blackwell GPUs, 36 Grace CPUs"; s.form = "Liquid-cooled rack"; });
  // GT 1030: GDDR5 is the reference card; the DDR4 card is a separate, slower variant on NVIDIA's own spec page.
  edit("gt-1030", (g) => {
    g.variants = [{ name: "GT 1030 DDR4", diff: "Same 384 cores, 1379 MHz boost and 2.1 Gbps DDR4 (about 17 GB/s): far slower than the GDDR5 card." }];
  });

  const pass2 = {
    "rtx-4090-laptop": ["nv-laptop-compare"], "rtx-4080-laptop": ["nv-laptop-compare"], "rtx-4070-laptop": ["nv-laptop-compare"],
    "rtx-4060-laptop": ["nv-laptop-compare"], "rtx-4050-laptop": ["nv-laptop-compare"],
    "rtx-6000-ada": ["nv-rtx6000ada", "ada-pro-table"], "rtx-5000-ada": ["ada-pro-table", "cgc-ada-pro"], "rtx-4500-ada": ["nv-rtx4500ada-ds", "ada-pro-table"],
    "rtx-4000-ada": ["ada-pro-table", "cgc-ada-pro"], "rtx-4000-sff-ada": ["ada-pro-table", "cgc-ada-pro"], "rtx-2000-ada": ["ada-pro-table", "ck-ada-pro"],
    "h100-sxm": ["nv-h100"], "h200": ["nv-h200"], "gh200": ["nv-gh200-ds"], "l40s": ["nv-l40s"], "l4": ["nv-l4"], "a100": ["smc-a100"], "v100": ["nv-v100-ds"],
    "jetson-agx-orin": ["nv-jetson-orin"], "jetson-orin-nano-super": ["nv-jetson-orin"],
    "gt-1030": ["nv-gt1030", "pny-gt1030"], "titan-xp": ["at-titanxp"],
    "rx-6950-xt": ["amd-6x50", "kg-6x50"], "rx-6750-xt": ["amd-6x50", "kg-6x50"], "rx-6650-xt": ["amd-6x50", "kg-6x50"], "rx-6700-xt": ["kg-6x50"],
    "rx-5700-xt": ["th-5700"], "rx-5700": ["th-5700"], "rx-5600-xt": ["amd-5600", "at-5600"], "rx-5500-xt": ["at-5600"],
    "rx-7800m": ["amd-7800m"],
    "radeon-pro-w7900": ["amd-w7900-ds"], "radeon-pro-w7800": ["amd-w7800-ds"], "radeon-pro-w7700": ["amd-w7700-ds"], "radeon-pro-w7600": ["amd-w7600-ds"],
    // descriptive entries (no numeric specs beyond what the vendor states)
    "gb200-nvl72": [], "dgx-station": [], "drive-agx-thor": [], "igx-thor": [],
  };
  Object.entries(pass2).forEach(([id, srcs]) => edit(id, (g) => {
    g.checked = CHECKED;
    g.sources = [...srcs, ...g.sources.filter((k) => !srcs.includes(k) && k !== "launch")];
    if (!g.sources.length) g.sources = ["launch"];
  }));
  edit("titan-xp", (g) => { g.checkNote = "NVIDIA published the boost clock (1582 MHz) but not a base clock, so none is shown."; });
  edit("rx-6700-xt", (g) => { g.checkNote = "Checked against a review spec table; AMD's own RX 6700 XT page is no longer online."; });
  edit("rx-5500-xt", (g) => { g.checkNote = "Checked against launch coverage; AMD's original RX 5500 XT page is no longer online."; });

  // ---------- Independent reviews (links only; no benchmark numbers are copied) ----------
  const R = (outlet, url) => ({ outlet, url });
  const REVIEWS = {
    "rtx-5090": [R("Tom's Hardware", "https://www.tomshardware.com/pc-components/gpus/nvidia-geforce-rtx-5090-review"), R("TechPowerUp", "https://www.techpowerup.com/review/nvidia-geforce-rtx-5090-founders-edition/"), R("Gamers Nexus", "https://gamersnexus.net/gpus/nvidia-geforce-rtx-5090-founders-edition-review-benchmarks-gaming-thermals-power"), R("KitGuru", "https://www.kitguru.net/components/graphic-cards/dominic-moass/nvidia-rtx-5090-review-ray-tracing-dlss-4-and-raw-power-explored/all/1/")],
    "rtx-5080": [R("Tom's Hardware", "https://www.tomshardware.com/pc-components/gpus/nvidia-geforce-rtx-5080-review"), R("TechSpot", "https://www.techspot.com/review/2947-nvidia-geforce-rtx-5080/"), R("Gamers Nexus", "https://gamersnexus.net/gpus/nvidia-geforce-rtx-5080-founders-edition-review-benchmarks-vs-5090-7900-xtx-4080-more"), R("KitGuru", "https://www.kitguru.net/components/graphic-cards/dominic-moass/nvidia-rtx-5080-review-efficiency-gains-but-a-performance-letdown/all/1/")],
    "rtx-5070-ti": [R("Tom's Hardware", "https://www.tomshardware.com/pc-components/gpus/nvidia-geforce-rtx-5070-ti-review-asus"), R("KitGuru", "https://www.kitguru.net/components/graphic-cards/dominic-moass/msi-rtx-5070-ti-ventus-3x-oc-review/all/1/"), R("PC Gamer", "https://www.pcgamer.com/hardware/graphics-cards/nvidia-rtx-5070-ti-review-msi-ventus-3x/")],
    "rtx-5070": [R("Tom's Hardware", "https://www.tomshardware.com/pc-components/gpus/nvidia-geforce-rtx-5070-review-founders-edition"), R("TechPowerUp", "https://www.techpowerup.com/review/nvidia-geforce-rtx-5070-founders-edition/"), R("PC Gamer", "https://www.pcgamer.com/hardware/graphics-cards/nvidia-rtx-5070-founders-edition-review/")],
    "rtx-5060-ti": [R("Tom's Hardware", "https://www.tomshardware.com/pc-components/gpus/nvidia-geforce-rtx-5060-ti-16gb-review"), R("TechSpot", "https://www.techspot.com/review/2979-nvidia-geforce-rtx-5060-ti-16gb/"), R("KitGuru", "https://www.kitguru.net/components/graphic-cards/dominic-moass/nvidia-rtx-5060-ti-16gb-review-ft-gigabyte-palit/all/1/")],
    "rtx-5060": [R("TechSpot", "https://www.techspot.com/review/2992-nvidia-geforce-rtx-5060/"), R("TechPowerUp", "https://www.techpowerup.com/review/zotac-geforce-rtx-5060-solo-8-gb/")],
    "rtx-5050": [R("Tom's Hardware", "https://www.tomshardware.com/pc-components/gpus/nvidia-geforce-rtx-5050-review"), R("TechPowerUp", "https://www.techpowerup.com/review/gigabyte-geforce-rtx-5050-gaming-oc/"), R("TechSpot", "https://www.techspot.com/review/3011-nvidia-geforce-rtx-5050/")],
    "rx-9070-xt": [R("Tom's Hardware", "https://www.tomshardware.com/pc-components/gpus/amd-radeon-rx-9070-xt-review"), R("KitGuru", "https://www.kitguru.net/components/graphic-cards/dominic-moass/amd-rx-9070-xt-review-ft-asrock/all/1/"), R("PC Gamer", "https://www.pcgamer.com/hardware/graphics-cards/amd-radeon-rx-9700-xt-review-asus-prime-oc/")],
    "rx-9070": [R("Tom's Hardware", "https://www.tomshardware.com/pc-components/gpus/amd-radeon-rx-9070-xt-review"), R("TechSpot", "https://www.techspot.com/review/2962-amd-radeon-9070/")],
    "rx-9060-xt": [R("Tom's Hardware", "https://www.tomshardware.com/pc-components/gpus/amd-radeon-rx-9060-xt-16gb-review"), R("TechSpot", "https://www.techspot.com/review/2996-amd-radeon-9060-xt/")],
    "arc-b580": [R("Tom's Hardware", "https://www.tomshardware.com/pc-components/gpus/intel-arc-b580-review-the-new-usd249-gpu-champion-has-arrived"), R("TechPowerUp", "https://www.techpowerup.com/review/intel-arc-b580/"), R("TechSpot", "https://www.techspot.com/review/2935-intel-arc-b580/"), R("KitGuru", "https://www.kitguru.net/components/graphic-cards/dominic-moass/intel-arc-b580-limited-edition-review/all/1/")],
    "arc-b570": [R("Tom's Hardware", "https://www.tomshardware.com/pc-components/gpus/intel-arc-b570-review-asrock-challenger-oc-tested"), R("TechSpot", "https://www.techspot.com/review/2943-intel-arc-b570/")],
    "rx-6950-xt": [R("Tom's Hardware", "https://www.tomshardware.com/reviews/amd-radeon-rx-6950-xt-review"), R("KitGuru", "https://www.kitguru.net/components/graphic-cards/dominic-moass/amd-rx-6950-xt-6750-xt-6650-xt-review-ft-sapphire/all/1")],
    "rx-6750-xt": [R("KitGuru", "https://www.kitguru.net/components/graphic-cards/dominic-moass/amd-rx-6950-xt-6750-xt-6650-xt-review-ft-sapphire/all/1")],
    "rx-6650-xt": [R("KitGuru", "https://www.kitguru.net/components/graphic-cards/dominic-moass/amd-rx-6950-xt-6750-xt-6650-xt-review-ft-sapphire/all/1")],
    "rx-5700-xt": [R("Tom's Hardware", "https://www.tomshardware.com/uk/reviews/amd-radeon-rx_5700-rx_5700_xt,6216.html"), R("AnandTech", "https://anandtech.com/show/14618/13")],
    "rx-5700": [R("Tom's Hardware", "https://www.tomshardware.com/uk/reviews/amd-radeon-rx_5700-rx_5700_xt,6216.html"), R("AnandTech", "https://anandtech.com/show/14618/13")],
    "titan-xp": [R("Tom's Hardware", "https://www.tomshardware.com/reviews/nvidia-titan-xp,5066.html"), R("Gamers Nexus", "https://gamersnexus.net/hwreviews/2892-nvidia-titan-xp-review-vs-1080-ti-benchmark?showall=1")],
    "l4": [R("StorageReview", "https://www.storagereview.com/pl/review/nvidia-l4-gpu-review-low-power-inferencing-wizard")],
  };
  Object.entries(REVIEWS).forEach(([id, list]) => edit(id, (g) => { g.reviews = list; }));

  D.updated = "14 December 2026";
  D.REPO = "https://github.com/happy2234/gpu-atlas";
  D.CONTACT = "gaurav@gpuatlas.in";
})();
