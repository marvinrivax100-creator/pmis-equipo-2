import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { adapter } from '../db.mjs';
import { generateDueReports } from '../lib/reports.mjs';

const directory = await mkdtemp(join(tmpdir(), 'pmis-acceptance-'));
const processEnv = { ...process.env, DATA_DIR: directory, PORT: '0', PMIS_PUBLIC_ORIGIN: '', PMIS_DEMO: 'true' };
const server = spawn(process.execPath, ['server.mjs'], { env: processEnv });
server.stderr.pipe(process.stderr);
const [output] = await Promise.race([
  once(server.stdout, 'data'),
  once(server, 'exit').then(([code]) => { throw new Error('Servidor detenido: ' + code); }),
]);
const base = 'http://127.0.0.1:' + String(output).match(/:(\d+)/)[1] + '/api/pmis/';
let checks = 0;

async function request(path, { cookie, body, method = body === undefined ? 'GET' : 'POST' } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return {
    status: response.status,
    data: await response.json(),
    cookie: response.headers.get('set-cookie')?.split(';')[0],
  };
}

async function test(path, expected, options) {
  const result = await request(path, options);
  assert.equal(result.status, expected, path + ' · ' + (result.data.error || ''));
  checks++;
  return result;
}

const samplePassword = 'Pruebas-solo-local-2026';
async function user(name, role, admin) {
  const account = { name, role, email: name + '@example.test', password: samplePassword };
  const { data } = await test('users', 201, { cookie: admin, body: account });
  const { cookie } = await test('login', 200, { body: account });
  return { ...account, id: data.id, cookie };
}

let sqlite;
try {
  await test('bootstrap', 200, { body: {} });
  const { cookie: admin } = await test('login', 200, { body: { email: 'admin@pmis.test', password: 'Pmis2026!' } });
  const executive = await user('ejecutivo', 'Ejecutivo', admin);
  const analyst = await user('analista', 'Analista', admin);
  const creative = await user('creativa', 'Creativo', admin);
  const manager = await user('gerente', 'Gerente de proyecto', admin);

  const campaign = { name: 'Lanzamiento', client_id: 'client-demo', start: '2096-01-01', end: '2096-03-31', budget: 785, objective: 'Validar el plan' };
  await test('campaigns', 403, { cookie: analyst.cookie, body: campaign });
  const { data: project } = await test('campaigns', 201, { cookie: executive.cookie, body: campaign });
  const path = 'campaigns/' + project.id;
  await test(path, 200, { cookie: executive.cookie, body: { ...campaign, budget: 895 }, method: 'PUT' });
  await test('campaigns/ausente', 404, { cookie: executive.cookie, body: campaign, method: 'PUT' });

  const brief = { campaign_id: project.id, title: 'Brief', objective: 'Propuesta', audience: 'Clientes' };
  const { data: entry } = await test('briefs', 201, { cookie: creative.cookie, body: brief });
  await test('briefs/' + entry.id, 200, { cookie: creative.cookie, body: { ...brief, audience: 'Público nuevo' }, method: 'PUT' });
  assert.equal((await test('briefs', 200, { cookie: creative.cookie })).data[0].audience, 'Público nuevo');

  const scheduleDate = '2096-01-31';
  const draft = {
    campaign_id: project.id, brief_id: entry.id, title: 'Publicación', date: '2096-01-20', channel: 'Web',
  };
  const concurrent = await Promise.all([1, 2].map(() => request('contents', { cookie: creative.cookie, body: draft })));
  assert.deepEqual(concurrent.map(result => result.status).sort(), [201, 400]);
  const content = concurrent.find(result => result.status === 201).data;
  await test('contents/' + content.id, 200, { cookie: creative.cookie, body: { ...draft, title: 'Pieza editada' }, method: 'PUT' });
  await test('briefs/' + entry.id, 409, { cookie: creative.cookie, method: 'DELETE' });
  await test(path, 400, { cookie: executive.cookie, method: 'DELETE' });
  const review = 'revisiones/' + content.id;
  await test(review, 200, { cookie: creative.cookie, body: { action: 'Versión', detail: 'Versión 1' } });
  await test(review, 200, { cookie: creative.cookie, body: { action: 'En revisión' } });
  await test(review, 200, { cookie: executive.cookie, body: { action: 'Cambios solicitados', detail: 'Ajustar el texto' } });
  await test(review, 200, { cookie: creative.cookie, body: { action: 'Versión', detail: 'Versión 2' } });
  await test(review, 200, { cookie: creative.cookie, body: { action: 'En revisión' } });
  await test(review, 200, { cookie: executive.cookie, body: { action: 'Aprobado' } });
  const { data: piece } = await test('contents/' + content.id, 200, { cookie: creative.cookie });
  assert.equal(piece.title, 'Pieza editada');
  assert.equal(piece.status, 'Aprobado');
  await test('contents/' + content.id, 409, { cookie: creative.cookie, method: 'DELETE' });
  const { data: other } = await test('contents', 201, { cookie: creative.cookie, body: { ...draft, date: '2096-01-21', channel: 'Instagram' } });
  await test('contents/' + other.id, 200, { cookie: creative.cookie, method: 'DELETE' });

  const assignment = { user_id: creative.id, role: 'Ejecutivo' };
  await test('asignaciones', 403, { cookie: analyst.cookie });
  await test('asignaciones/' + project.id, 200, { cookie: manager.cookie, body: assignment, method: 'PUT' });
  assert.equal((await test('asignaciones', 200, { cookie: manager.cookie })).data[0].role, assignment.role);
  assert.equal((await test('state', 200, { cookie: creative.cookie })).data.user.role, 'Creativo');
  await test('roles', 403, { cookie: manager.cookie, body: { name: 'Otro', permissions: ['usuarios'] } });
  await test('asignaciones/' + project.id + '?user=' + creative.id, 200, { cookie: manager.cookie, method: 'DELETE' });

  const query = new URLSearchParams({ client_id: 'client-demo', campaign_id: project.id, from: '2096-01-01', to: scheduleDate, channel: 'Web' });
  const kpi = (await test('indicadores?' + query, 200, { cookie: analyst.cookie })).data;
  assert.deepEqual(kpi.totals, { campaigns: 1, budget: 895, pieces: 1, approved: 1 });
  assert.deepEqual(kpi.channels, [{ channel: 'Web', pieces: 1, approved: 1 }]);
  query.set('channel', 'TikTok');
  assert.equal((await test('indicadores?' + query, 200, { cookie: analyst.cookie })).data.totals.pieces, 0);

  const schedule = { name: 'Reporte periódico', client_id: 'client-demo', campaign_id: project.id, frequency: 'monthly', first_day: scheduleDate };
  await test('programaciones', 403, { cookie: creative.cookie, body: schedule });
  const { data: recurring } = await test('programaciones', 201, { cookie: analyst.cookie, body: schedule });
  sqlite = new DatabaseSync(join(directory, 'pmis.sqlite'));
  sqlite.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000');
  const db = adapter(sqlite);
  await generateDueReports(db, new Date('2096-01-31T05:59:00Z'));
  assert.equal((await test('reportes', 200, { cookie: analyst.cookie })).data.length, 0);
  await Promise.all([1, 2].map(() => generateDueReports(db, new Date('2096-01-31T06:00:00Z'))));
  const { data: list } = await test('reportes', 200, { cookie: analyst.cookie });
  assert.equal(list.length, 1);
  const { data: automatic } = await test('reportes/' + list[0].id, 200, { cookie: analyst.cookie });
  assert.equal(automatic.snapshot.totals.approved, 1);
  assert.equal(automatic.snapshot.filters.to, '2096-01-30');
  assert.equal((await test('programaciones', 200, { cookie: analyst.cookie })).data[0].next_day, '2096-02-29');
  await generateDueReports(db, new Date('2096-02-29T06:00:00Z'));
  assert.equal((await test('programaciones', 200, { cookie: analyst.cookie })).data[0].next_day, '2096-03-31');
  await test('programaciones/' + recurring.id, 200, { cookie: analyst.cookie, method: 'DELETE' });
  assert.equal((await test('reportes', 200, { cookie: analyst.cookie })).data.length, 2);

  const { data: quick } = await test('reportes', 201, { cookie: analyst.cookie, body: { campaign_id: project.id } });
  assert.equal(quick.name, 'Reporte de Lanzamiento');
  const { data: next } = await test('programaciones', 201, { cookie: analyst.cookie, body: schedule });
  const run = { cookie: analyst.cookie, body: { action: 'run' } };
  const { data: firstRun } = await test('programaciones/' + next.id, 201, run);
  const { data: repeated } = await test('programaciones/' + next.id, 200, run);
  assert.equal(repeated.id, firstRun.id);
  assert.equal(repeated.alreadyGenerated, true);
  assert.equal((await test('programaciones', 200, { cookie: analyst.cookie })).data[0].next_day, scheduleDate);
  await test('programaciones/' + next.id, 200, { cookie: analyst.cookie, method: 'DELETE' });

  await test('reset-request', 202, { body: { email: 'desconocida@example.test' } });
  await test('reset-request', 202, { body: { email: creative.email } });
  assert((await test('state', 200, { cookie: admin })).data.users.find(account => account.id === creative.id).recovery_requested);
  await test('users/' + creative.id, 403, { cookie: analyst.cookie, body: { action: 'reset' } });
  const { data: link } = await test('users/' + creative.id, 200, { cookie: admin, body: { action: 'reset' } });
  const reset = { token: link.token, password: 'Nueva-clave-pruebas-2026' };
  await test('reset-password', 200, { body: reset });
  await test('reset-password', 400, { body: reset });
  await test('login', 401, { body: creative });
  await test('state', 401, { cookie: creative.cookie });
  const { cookie: updated } = await test('login', 200, { body: { ...creative, password: reset.password } });
  await test('users/' + creative.id, 200, { cookie: admin, body: { name: 'Nombre editado', email: 'editado@example.test' }, method: 'PUT' });
  await test('state', 401, { cookie: updated });
  await test('login', 200, { body: { email: 'editado@example.test', password: reset.password } });
  await test('users/' + creative.id, 200, { cookie: admin, method: 'DELETE' });
  await test('login', 401, { body: { email: 'editado@example.test', password: reset.password } });
  console.log(`${checks} respuestas API verificadas, más comprobaciones de datos, concurrencia, permisos y fechas de programación.`);
} finally {
  sqlite?.close();
  if (server.exitCode === null) {
    const done = once(server, 'exit');
    server.kill();
    await done;
  }
  await rm(directory, { recursive: true, force: true });
}
