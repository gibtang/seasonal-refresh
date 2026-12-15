# Snapshot fallback contract (page-side)

Issue: gibtang/seasonal-refresh#7. Every site reading seasonal-refresh R2 data must
render a bundled last-known snapshot when the live object is missing or too old —
never an empty section. Copy `worker/snapshot-fallback.ts` once per repo and route
every snapshot through it.

## Storage contract (written by seasonal-refresh)

R2 bucket `seasonal-data`, key `sites/<siteKey>/<dataset>.json`:

```json
{ "fetchedAt": "2026-12-15T03:04:05.678Z", "validUntil": "2026-12-15", "payload": { ... } }
```

- `fetchedAt` — ISO-8601 UTC, always present on worker-written objects.
- `validUntil` — optional. ISO datetime, or `YYYY-MM-DD`, which is inclusive
  through the end of that UTC day (open.er-api.com stamps are date-only).
- `payload` — dataset body. Forecast/climate/bloom payloads carry
  `attribution: { text: "Weather data by Open-Meteo.com", url: "https://open-meteo.com/" }`.

The central `/payload` route is auth-protected; sites with an R2 binding read the
bucket directly (`DATA.get(...)`). Do not invent a public HTTP endpoint.

## Freshness thresholds

| dataset(s) | stale when fetchedAt older than |
|---|---|
| `forecast` | 24 h |
| `fx` | 48 h |
| everything else (`climate`, `bloom`, `holidays`, `sun`, `moon`) | 7 d |

Exactly at the threshold the snapshot is still fresh; older by any amount is stale.
A present-but-unparseable `fetchedAt` is stale, never trusted. `validUntil` in the
past overrides a fresh `fetchedAt`.

## States and required rendering

`resolveSnapshot(envelope, dataset, now, fallback)` → `{ state, data, fetchedAt }`:

- `fresh` — render `payload` with its normal stamps.
- `stale` / `missing` — render the bundled fallback (`data`) with a visible
  "as of" line: the stale object's `fetchedAt` when available, otherwise the
  fallback's own bundled stamp.

### Fallback bundle rules

- Fallback values must be real, verified snapshots (copied from a known-good R2
  object or existing verified local data). Never invent or hand-wave sample values.
- Refresh the bundle whenever a dataset materially changes; the bundle lives next
  to the page's data module (one file per site, not per page).
- If a dataset has no user-facing surface on a site, no fallback is required —
  don't render an unused panel just to have a fallback.

## Attribution & source notes (issue #4)

Wherever forecast/climate/bloom data renders, show
`Weather data by Open-Meteo.com` linking https://open-meteo.com/ (CC BY 4.0).
In the updated-stamp line, note the source even where no link is required:
FX → `open.er-api.com`, holidays → `nager.date` (TW/TH/MY: Google public holiday
calendar). Sun/moon data is computed in-repo (NOAA solar position / synodic
formula) — no external attribution.
