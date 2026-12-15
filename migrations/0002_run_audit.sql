-- Durable audit of every full run (cron /manual): id, timestamps, status, full
-- results payload including failure details, crash error. Additive only — the
-- existing snapshots/thsrc_state tables and the R2 _meta/lastrun.json record are
-- untouched, so old and new worker versions can interleave safely. Rollback is a
-- plain DROP TABLE run_audit; wrangler d1 migrations apply is idempotent.
CREATE TABLE IF NOT EXISTS run_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL,
  slot TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok', 'partial', 'failed', 'crashed')),
  ok_count INTEGER NOT NULL,
  fail_count INTEGER NOT NULL,
  results_json TEXT NOT NULL,
  error TEXT
);

CREATE INDEX IF NOT EXISTS idx_run_audit_started_at ON run_audit (started_at);
