# 4. Offline-first phone: SQLite cache, upload queue, last-write-wins sync

Date: 2026-12-14. Status: accepted.

## Decision

- The phone keeps everything it shows in SQLite (expo-sqlite, JSON documents keyed by id). Screens read only local data, so the app opens and works offline.
- Photos are saved to the app's documents folder first, then uploaded by a queue with backoff (2 s to 5 min). A 402 parks the photo until the user upgrades.
- Budgets and receipt fixes are written locally as pending changes and pushed; then the app pulls everything changed after its cursor (`updatedAt`).
- Conflicts: last write wins per row. Ties break on device id, then on content, so every order of merges ends in the same state (property test). The server clamps clocks that run more than 5 minutes ahead, so a phone with a wrong clock cannot win forever.

## Options not taken

CRDTs or a sync engine product (PowerSync, ElectricSQL, WatermelonDB sync): built for collaborative editing. Here one person owns their data and edits are rare, so per-row last-write-wins is enough and keeps the server a plain REST API.
