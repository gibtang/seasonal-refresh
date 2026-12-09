CREATE TABLE IF NOT EXISTS snapshots (
  site TEXT NOT NULL,
  dataset TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  valid_until TEXT,
  source TEXT NOT NULL,
  bytes INTEGER,
  PRIMARY KEY (site, dataset)
);

CREATE TABLE IF NOT EXISTS thsrc_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_hash TEXT,
  last_summary TEXT,
  changed_at TEXT
);
