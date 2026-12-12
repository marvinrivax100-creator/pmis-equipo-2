import { createServer } from 'node:http';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { adapter } from './db.mjs';
import { demoEmail, hash, service } from './lib/service.mjs';
import { generateDueReports } from './lib/reports.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, 'dist');
const dataDir = process.env.DATA_DIR || join(root, 'data');
const publicUrl = process.env.PMIS_PUBLIC_ORIGIN && new URL(process.env.PMIS_PUBLIC_ORIGIN);
if (publicUrl && (publicUrl.protocol !== 'https:' || publicUrl.href !== publicUrl.origin + '/')) {
  throw new Error('PMIS_PUBLIC_ORIGIN debe ser un origen HTTPS sin ruta.');
}
const allowDemo = !publicUrl && process.env.PMIS_DEMO !== 'false';

mkdirSync(dataDir, { recursive: true });
const sqlite = new DatabaseSync(join(dataDir, 'pmis.sqlite'));
sqlite.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL');
sqlite.exec('CREATE TABLE IF NOT EXISTS _migrations(name TEXT PRIMARY KEY)');
sqlite.exec('BEGIN IMMEDIATE');
try {
  const migrations = join(root, 'migrations');
  for (const file of readdirSync(migrations).filter(name => name.endsWith('.sql')).sort()) {
    if (sqlite.prepare('SELECT 1 FROM _migrations WHERE name=?').get(file)) continue;
    sqlite.exec(readFileSync(join(migrations, file), 'utf8'));
    sqlite.prepare('INSERT INTO _migrations VALUES(?)').run(file);
  }
  sqlite.exec('COMMIT');
} catch (error) {
  sqlite.exec('ROLLBACK');
  throw error;
}

if (process.argv[2] === '--init-admin') {
  try {
    const email = process.argv[3]?.trim().toLowerCase() || '';
    const password = readFileSync(0, 'utf8').replace(/\r?\n$/, '');
    if (!/^\S+@\S+\.\S+$/.test(email) || email === demoEmail || password.length < 12) {
      throw new Error('Usa un correo válido y una contraseña de al menos 12 caracteres.');
    }
    const passwordHash = await hash(password);
    sqlite.exec('BEGIN IMMEDIATE');
    try {
      const existingAdmin = sqlite.prepare(
        "SELECT id FROM users WHERE role='Administrador' AND active=1 AND email<>?"
      ).get(demoEmail);
      if (existingAdmin) throw new Error('Ya existe un administrador activo.');
      sqlite.prepare('UPDATE users SET active=0 WHERE email=?').run(demoEmail);
      sqlite.prepare('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email=?)').run(demoEmail);
      sqlite.prepare('INSERT INTO users (id,name,email,password,role,active) VALUES (?,?,?,?,?,1)')
        .run(crypto.randomUUID(), 'Administrador PMIS', email, passwordHash, 'Administrador');
      sqlite.exec('COMMIT');
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
    console.log('Administrador creado.');
  } finally {
    sqlite.close();
  }
} else {
  const db = adapter(sqlite);
  const handle = service(db, {
    allowDemo,
    secureCookie: Boolean(publicUrl) || process.env.COOKIE_SECURE === 'true',
  });
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.woff2': 'font/woff2',
  };
  const server = createServer(async (req, res) => {
    try {
      const origin = publicUrl?.origin || 'http://' + req.headers.host;
      const url = new URL(req.url, origin);
      if (url.origin !== origin) {
        res.writeHead(400).end();
        return;
      }
      if (url.pathname.startsWith('/api/pmis/')) {
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 1024 * 1024) {
            res.writeHead(413).end();
            return;
          }
          chunks.push(chunk);
        }
        const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks);
        const response = await handle(new Request(url, { method: req.method, headers: req.headers, body }));
        res.writeHead(response.status, {
          ...Object.fromEntries(response.headers),
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(Buffer.from(await response.arrayBuffer()));
        return;
      }
      const target = resolve(dist, '.' + decodeURIComponent(url.pathname));
      const pathFromDist = relative(dist, target);
      if (pathFromDist === '..' || pathFromDist.startsWith('..' + sep) || isAbsolute(pathFromDist)) {
        res.writeHead(403).end();
        return;
      }
      const file = extname(target) && existsSync(target) && statSync(target).isFile()
        ? target
        : join(dist, 'index.html');
      if (!existsSync(file)) {
        res.writeHead(404).end('Ejecuta npm run build antes de iniciar.');
        return;
      }
      const content = readFileSync(file);
      res.writeHead(200, {
        'Content-Type': types[extname(file)] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'No se pudo procesar la solicitud.' }));
    }
  });

  const portArg = process.argv.indexOf('--port');
  const port = Number(process.env.PORT || (portArg >= 0 ? process.argv[portArg + 1] : 3000));
  let runningReports = false;
  async function runReports() {
    if (runningReports) return;
    runningReports = true;
    try { await generateDueReports(db); }
    catch (error) { console.error('Error al generar reportes programados:', error.message); }
    finally { runningReports = false; }
  }
  const reportTimer = setInterval(runReports, 30_000);
  reportTimer.unref();
  void runReports();
  server.listen(port, process.env.HOST || '127.0.0.1', () => {
    console.log('PMIS disponible en http://localhost:' + server.address().port);
  });
  process.on('SIGTERM', () => {
    clearInterval(reportTimer);
    server.close(() => sqlite.close());
  });
}
