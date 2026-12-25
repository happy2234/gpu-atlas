# GPU catalogue: batch queue

Each daily run takes the FIRST unticked batch, researches it, writes `data/catalog/<file>.csv`, and ticks it here with the date and row count.
Format and rules: see `data/catalog/README.md`.

- [x] 01 nvidia-1997-2002.csv — NVIDIA desktop: RIVA 128/ZX, RIVA TNT, TNT2 (Ultra, M64, Vanta), GeForce 256 (SDR/DDR), GeForce2 (MX/MX 200/MX 400/GTS/Pro/Ti/Ultra), GeForce3 (base/Ti 200/Ti 500), GeForce4 MX (420/440/440-8x/460/4000), GeForce4 Ti (4200/4200-8x/4400/4600/4800/4800 SE) (2026-12-18, 32 rows)
- [x] 02 nvidia-2003-2006.csv — NVIDIA desktop: GeForce FX 5000 series, GeForce 6 series, GeForce 7 series (2026-12-19, 64 rows)
- [x] 03 nvidia-2006-2009.csv — NVIDIA desktop: GeForce 8, GeForce 9, GeForce 200 series (2026-12-20, 34 rows)
- [x] 04 nvidia-2010-2013.csv — NVIDIA desktop: GeForce 400, 500, 600 series (2026-12-21, 32 rows)
- [x] 05 nvidia-2013-2016.csv — NVIDIA desktop: GeForce 700, GTX TITAN family (Kepler/Maxwell), GeForce 900 (2026-12-22, 21 rows)
- [x] 06 nvidia-laptop.csv — NVIDIA laptop: GeForce Go, 8M–900M, GTX 10 mobile, MX 100–500, GTX 16 mobile, RTX 20 laptop gaps (2026-12-23, 119 rows)
- [x] 07 nvidia-quadro.csv — NVIDIA workstation: Quadro (FX, NVS, Kepler/Maxwell/Pascal/Turing), RTX A-series (Ampere) gaps (2026-12-24, 129 rows)
- [x] 08 nvidia-datacenter.csv — NVIDIA data center: Tesla C/M/K/P/V/T4, A-series (A2/A10/A16/A30/A40/A100), H/L-series gaps (2026-12-24, 47 rows)
- [x] 09 ati-1985-2002.csv — ATI: Mach, 3D Rage family, Rage 128, Radeon 7000/7200/7500, 8500, 9000–9800 series (2026-12-24, 44 rows)
- [x] 10 ati-2003-2008.csv — ATI/AMD: Radeon X300–X850, X1000 series, HD 2000, HD 3000, HD 4000 series (2026-12-24, 70 rows)
- [x] 11 amd-2009-2014.csv — AMD: Radeon HD 5000, 6000, 7000, R5/R7/R9 200 series (2026-12-24, 49 rows)
- [x] 12 amd-2015-2019.csv — AMD: R9 300/Fury/Nano, RX 400, RX 500, Vega 56/64, Radeon VII, RX 5000 gaps (2026-12-24, 25 rows)
- [x] 13 amd-laptop-pro.csv — AMD: Mobility Radeon/Radeon HD M/RX M laptop GPUs, FireGL/FirePro/Radeon Pro workstation (2026-12-25, 182 rows; +93 gap-fill rows 2026-12-25, 275 total)
- [x] 14 amd-datacenter.csv — AMD: FirePro S, Radeon Instinct MI6/MI8/MI25/MI50/MI60, Instinct MI100/MI200 gaps (2026-12-25, 23 rows)
- [x] 15 intel.csv — Intel: i740, Larrabee-era notes excluded, Arc A/B gaps, Data Center GPU Flex/Max, Gaudi excluded (2026-12-24, 22 rows)
- [x] 16 intel-integrated.csv — Intel integrated (seg integrated): GMA, HD Graphics, UHD, Iris/Iris Pro/Iris Xe, Arc integrated (2026-12-24, 70 rows)
- [x] 17 amd-integrated.csv — AMD integrated (seg integrated): Radeon HD APU graphics, Vega 3–11, 610M–890M, Radeon 8060S (2026-12-24, 58 rows)
- [x] 18 classic.csv — Pre-2000 classics (seg classic): 3dfx Voodoo family, Matrox, S3, Rendition, 3Dlabs, PowerVR PCX, Trident, Cirrus Logic (2026-12-24, 61 rows)
- [x] 19 apple.csv — Apple (seg mobile): A-series GPUs; M-series gaps (seg systems) (2026-12-24, 27 rows)
- [x] 20 qualcomm.csv — Qualcomm Adreno (seg mobile) (2026-12-24, 56 rows)
- [x] 21 arm-mobile.csv — Arm Mali/Immortalis, Imagination PowerVR mobile, Samsung Xclipse (seg mobile) (2026-12-25, 96 rows)
