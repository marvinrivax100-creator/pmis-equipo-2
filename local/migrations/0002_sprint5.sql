UPDATE roles SET permissions = '["clientes","campanas","contenidos","aprobar","usuarios","asignar"]'
WHERE name = 'Administrador';

INSERT OR IGNORE INTO roles VALUES
 ('Gerente de proyecto','Gestiona campañas y asigna responsabilidades.','["campanas","asignar"]',1);

CREATE TABLE briefs (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  objective TEXT NOT NULL,
  audience TEXT NOT NULL,
  created TEXT NOT NULL
);

ALTER TABLE contents ADD COLUMN brief_id TEXT REFERENCES briefs(id) ON DELETE SET NULL;

CREATE TABLE creative_history (
  id INTEGER PRIMARY KEY,
  content_id TEXT NOT NULL REFERENCES contents(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('Versión','En revisión','Comentario','Aprobado','Cambios solicitados')),
  detail TEXT NOT NULL,
  actor TEXT NOT NULL,
  created TEXT NOT NULL
);
CREATE INDEX creative_history_content ON creative_history(content_id,id);

CREATE TABLE project_members (
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL REFERENCES roles(name) ON UPDATE CASCADE ON DELETE RESTRICT,
  PRIMARY KEY (campaign_id,user_id)
);

CREATE TABLE reports (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  created TEXT NOT NULL,
  snapshot TEXT NOT NULL
);
