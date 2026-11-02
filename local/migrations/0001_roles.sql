CREATE TABLE roles (
 name TEXT PRIMARY KEY COLLATE NOCASE NOT NULL,
 description TEXT NOT NULL DEFAULT '',
 permissions TEXT NOT NULL DEFAULT '[]',
 system INTEGER NOT NULL DEFAULT 0
);
INSERT INTO roles VALUES
 ('Administrador','Administra usuarios, campañas, contenidos y roles.','["clientes","campanas","contenidos","aprobar","usuarios"]',1),
 ('Ejecutivo','Gestiona clientes, campañas y aprueba contenido.','["clientes","campanas","contenidos","aprobar"]',1),
 ('Creativo','Crea contenidos y los envía a revisión.','["contenidos"]',1),
 ('Analista','Consulta información y exporta reportes.','[]',1);
