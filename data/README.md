# Your own India price checks

`india-prices.csv` is the master list of prices **you** checked at Indian shops. On every build the site:

- groups rows by `date` (each date is one price check),
- keeps only `new` cards (used, refurbished and imported rows are ignored),
- shows the **lowest in-stock price** per card, linked to that shop's listing,
- lists **every shop** you checked on the card's page,
- keeps a card's previous price (with its old date) if you didn't check it that day. Nothing is ever estimated.

When your latest check date is newer than the GPUPrix snapshot in `assets/data-meta.js`, your prices become the site's prices and the site says "GPU Atlas price checks at Indian shops".

## Columns

| Column | Required | Example | Notes |
|---|---|---|---|
| `date` | yes | `2026-12-20` | Day you checked, `YYYY-MM-DD` |
| `card` | yes | `rtx-5070` | The card's id on GPU Atlas (the part after `/gpu/` in its URL) |
| `shop` | yes | `Vedant Computers` | Shop name as buyers know it |
| `price` | yes | `99999` | Rupees incl. GST. `₹` and commas are fine |
| `url` | recommended | `https://…` | Link to the exact listing. Shown as the source |
| `stock` | no (default `in`) | `in` / `out` | |
| `condition` | no (default `new`) | `new` / `used` / `refurbished` / `imported` | Only `new` counts |
| `note` | no | `16 GB version` | Shown under the price for the lowest listing |

Tracked card ids today: `rtx-5090`, `rtx-5080`, `rtx-5070-ti`, `rtx-5070`, `rtx-5060-ti` (record the **16 GB** version), `rtx-5060`, `rtx-5050`, `rx-9070-xt`, `rx-9070`, `rx-9070-gre`, `rx-9060-xt` (**16 GB** version), `rx-7600`, `arc-b580`, `arc-b570`. Any other id from the database (for example `rtx-4060`) adds that card to the tracker.

See `india-prices.example.csv` for the format. The build ignores that file. Don't copy its made-up prices.

Rows with a bad date, a missing card or shop, or no price are skipped with a warning in the build log; the build never fails because of them.

## Entering prices from a Google Sheet

1. Make a Google Sheet with the same header row: `date,card,shop,price,url,stock,condition,note`.
2. **File → Share → Publish to web**, choose that sheet and **Comma-separated values (.csv)**, and copy the link.
3. In GitHub: **Settings → Secrets and variables → Actions → New repository secret**, name `PRICES_SHEET_CSV_URL`, paste the link.
4. The **Sync prices from Google Sheet** workflow runs every day at 07:45 IST (or run it by hand from the Actions tab). It adds new sheet rows to `india-prices.csv`, updates a row when the same date, card, shop and condition appear again, commits the file and redeploys the site.

The CSV in the repo stays the master copy: deleting a row from the sheet doesn't delete it from the CSV. To remove a price, delete it from `india-prices.csv`.

To sync by hand on your computer: `PRICES_SHEET_CSV_URL="<link>" node scripts/sync-sheet.cjs`
