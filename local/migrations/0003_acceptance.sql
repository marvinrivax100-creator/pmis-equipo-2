CREATE TABLE report_schedules (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  client_id TEXT REFERENCES clients(id) ON DELETE CASCADE,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE CASCADE,
  frequency TEXT NOT NULL CHECK (frequency IN ('daily','weekly','monthly')),
  first_day TEXT NOT NULL,
  next_day TEXT NOT NULL
);
CREATE INDEX report_schedules_due ON report_schedules(next_day);

UPDATE roles SET permissions=json_insert(permissions,'$[#]','programar')
WHERE name IN ('Administrador','Ejecutivo','Analista');

CREATE TABLE password_resets (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requested_at TEXT NOT NULL,
  token_hash TEXT UNIQUE,
  expires INTEGER
);
