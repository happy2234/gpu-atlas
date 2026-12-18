# GPU catalogue

One CSV per batch. Each row becomes a full spec page at `/gpu/<id>/` and appears on `/all-gpus/`.

Header (exact):
`id,name,brand,seg,series,arch,status,launch,msrp,chip,process,transistors,die,cores,base,boost,mem,memType,bus,bw,power,pcie,summary,sources`

- **id** lowercase slug (letters, digits, hyphens), unique across the site. Rows whose id already exists are skipped.
- **brand** NVIDIA, AMD, ATI, Intel, Apple, Qualcomm, Arm, 3dfx, Matrox, S3, … (ATI cards: brand `AMD` with name starting "ATI" is fine only if the card was sold as AMD; otherwise use `ATI`).
- **seg** desktop, laptop, pro, datacenter, systems, edge, integrated, mobile, classic.
- **status** legacy (default), previous, current.
- **launch** YYYY-MM-DD, YYYY-MM or YYYY. **msrp** USD number, only if a source states it.
- **transistors** in billions. **die** mm². **cores** "N CUDA cores", "N stream processors", or text like "16 pixel pipelines, 6 vertex shaders".
- **base / boost** MHz. **mem** "256 MB" or "8 GB". **bus** bits. **bw** GB/s. **power** W.
- **summary** one short factual sentence.
- **sources** `Title|URL` pairs separated by `;` — pages actually read for that row.

Rules: never estimate (leave a cell empty), cite every row, don't copy another site's database (no TechPowerUp GPU Database scraping). Prefer vendor pages, then Wikipedia's GPU list articles.
