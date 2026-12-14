# Extraction eval set

Put labelled receipt photos here (not committed: they can contain personal data).

- `name.jpg`: the photo, resized like the app does (1600 px long side)
- `name.json`: `{"merchant": "...", "purchasedOn": "YYYY-MM-DD", "currency": "EUR", "totalMinor": 1234, "lineCount": 7}`

Run (spends tokens): `cd apps/api && npx tsx scripts/eval-extraction.ts ../../evals/receipts`
