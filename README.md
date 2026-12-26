# LedgerMatchLab

[Open the interactive demo](https://salmankm9202.github.io/LedgerMatchLab.html) · [Frontend source](app.ts) · [Portfolio](https://salmankm9202.github.io/)

## Angular 22 and TypeScript workspace

Filter transactions by currency, reference and status. Mark exceptions reviewed, reload the page and export the filtered rows. Review flags are saved in local browser storage, separate from the ledger. The hosted demo uses three precomputed synthetic reports. Start the local API at the root URL for custom CSV analysis and SQLite persistence.

The compiled interface is included for immediate use. To change the UI, edit `app.ts` and `styles.css`, then rebuild with Node.js 24 and npm.

```sh
npm ci
npm run build
```

The build embeds dependencies and the sample data into `index.html`. This keeps the interface usable offline. Angular templates are compiled at runtime via @angular/compiler for this demo.

**Which bank movements need manual review?**

Reconcile records by normalized reference and currency. Use decimal parsing and integer cents for signed amounts. Classify missing counterparts, repeated keys and differences beyond tolerance. Duplicates take priority, even when balances cancel.

![Dashboard with synthetic results](preview.png)

## Reproduce the example

Use Linux, .NET 10 SDK and Python 3.12 with venv. The Python executable must be available as `python3` or configured using the PYTHON environment variable.

```bash
python3 -m venv .venv
source .venv/bin/activate
python3 -m unittest -v
dotnet run --urls http://127.0.0.1:5080
```

Open [localhost:5080](http://127.0.0.1:5080) and select **Run analysis**. Leave the file input empty to use the [synthetic example](sample.csv).

With **Tolerance (cents) = 0**, expect **Exceptions = 16**. Raise the tolerance from zero to seven cents. Small differences become matches while missing or duplicate records stay flagged.

## Input contract

CSV header: `source,reference,currency,amount`

Use bank or ledger, a nonempty reference, three-letter currency and an amount with at most two decimal places. Different currencies never offset. No FX conversion, fuzzy matching or automatic posting. Use fabricated records only. Each upload supports up to 10,000 data rows and 500 KB. Settings range from 0 to 10000.

## Architecture

The ASP.NET Core API checks requests, passes JSON on standard input to a short-lived Python worker, and stores successful results in SQLite using parameterized queries. Two workers can run concurrently, with a 30-second limit per request. The browser renders the report, filters rows locally and downloads JSON.

| Endpoint | Result |
| --- | --- |
| POST /api/analyze | JSON body with csv string and numeric setting. Returns 201 and the report ID. |
| GET /api/reports | Latest 30 report IDs with UTC times and settings |
| GET /api/reports/1 | Metrics, plot data and detailed rows |
| GET /api/reports/1?download=true | JSON attachment |

```bash
python3 -c 'import json; print(json.dumps(dict(csv=open("sample.csv").read(), setting=0)))' | \
  curl -i -H 'Content-Type: application/json' --data-binary @- http://127.0.0.1:5080/api/analyze
```

The app is for local use. There is no authentication. Use non-sensitive inputs and keep it bound to loopback. Reports persist in `reports.db` until removed. Set REPORT_DB to change the path.
