import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dataDir = await mkdtemp(join(tmpdir(), 'pmis-sprint5-'));
let server;
let base;

async function start() {
  server = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, DATA_DIR: dataDir, PORT: '0', PMIS_PUBLIC_ORIGIN: '', PMIS_DEMO: 'true' },
  });
  server.stderr.pipe(process.stderr);
  const [output] = await Promise.race([
    once(server.stdout, 'data'), once(server, 'exit').then(([code]) => { throw Error('PMIS terminó: ' + code); }),
  ]);
  base = 'http://127.0.0.1:' + String(output).match(/:(\d+)/)[1] + '/api/pmis/';
}

async function stop() {
  if (!server || server.exitCode !== null) return;
  const done = once(server, 'exit');
  server.kill();
  await done;
}

async function call(path, expected, { method = 'GET', body, cookie } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  assert.equal(response.status, expected, path + ' ' + JSON.stringify(data));
  return { data, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

try {
  await start();
  await call('bootstrap', 200, { method: 'POST', body: {} });
  const admin = (await call('login', 200, {
    method: 'POST', body: { email: 'admin@pmis.test', password: 'Pmis2026!' },
  })).cookie;
  const designer = { name: 'Creativa de pruebas', email: 'creativa@pmis.test', password: 'Pruebas-2026!', role: 'Creativo' };
  const { data: person } = await call('users', 201, { method: 'POST', body: designer, cookie: admin });
  const creator = (await call('login', 200, { method: 'POST', body: designer })).cookie;
  const { data: campaign } = await call('campaigns', 201, {
    method: 'POST', cookie: admin, body: {
      name: 'Campaña Sprint 5', client_id: 'client-demo', objective: 'Verificar integración',
      start: '2026-12-01', end: '2026-12-31', budget: 100,
    },
  });
  await call('briefs', 400, { method: 'POST', body: {
    campaign_id: campaign.id, client_id: 'otro-cliente', title: 'Brief inválido', objective: 'Objetivo', audience: 'Audiencia',
  }, cookie: creator });
  const { data: brief } = await call('briefs', 201, { method: 'POST', body: {
    campaign_id: campaign.id, title: 'Brief de campaña', objective: 'Presentar la campaña', audience: 'Clientes',
  }, cookie: creator });
  const { data: piece } = await call('contents', 201, { method: 'POST', body: {
    campaign_id: campaign.id, brief_id: brief.id, title: 'Publicación de prueba', date: '2026-12-15', channel: 'Web',
  }, cookie: creator });
  const review = 'revisiones/' + piece.id;
  await call(review, 400, { method: 'POST', body: { action: 'Comentario', detail: 'Sin revisar' }, cookie: creator });
  await call(review, 200, { method: 'POST', body: { action: 'Versión', detail: 'Primera propuesta' }, cookie: creator });
  await call(review, 200, { method: 'POST', body: { action: 'En revisión' }, cookie: creator });
  await call(review, 403, { method: 'POST', body: { action: 'Aprobado' }, cookie: creator });
  await call(review, 200, { method: 'POST', body: { action: 'Comentario', detail: 'Verificado' }, cookie: admin });
  await call(review, 200, { method: 'POST', body: { action: 'Aprobado' }, cookie: admin });
  assert.equal((await call('contents/' + piece.id, 200, { cookie: creator })).data.status, 'Aprobado');
  assert.equal((await call(review, 200, { cookie: creator })).data.length, 4);

  const assignment = { user_id: person.id, role: 'Creativo' };
  await call('asignaciones/' + campaign.id, 403, { method: 'PUT', body: assignment, cookie: creator });
  await call('asignaciones/' + campaign.id, 200, { method: 'PUT', body: assignment, cookie: admin });
  const filters = { campaign_id: campaign.id, from: '2026-12-01', to: '2026-12-31' };
  const query = new URLSearchParams(filters);
  await call('indicadores?' + query, 401);
  const { data: kpis } = await call('indicadores?' + query, 200, { cookie: creator });
  assert.deepEqual(kpis.totals, { campaigns: 1, budget: 100, pieces: 1, approved: 1 });
  assert.deepEqual(kpis.trend, [{ month: '2026-12', pieces: 1, approved: 1 }]);
  const { data: report } = await call('reportes', 201, {
    method: 'POST', body: { ...filters, name: 'Reporte Sprint 5' }, cookie: creator,
  });
  assert.deepEqual(report.snapshot, kpis);
  await stop();
  await start();
  assert.equal((await call('reportes/' + report.id, 200, { cookie: creator })).data.snapshot.totals.approved, 1);
  assert.equal((await call('asignaciones', 200, { cookie: admin })).data[0].user_id, person.id);
  await call('logout', 200, { method: 'POST', body: {}, cookie: creator });
  await call(review, 401, { cookie: creator });
  console.log('Sprint 5: briefs, versiones, revisión y permisos, KPIs, reportes y asignaciones conservados tras reiniciar.');
} finally {
  await stop();
  await rm(dataDir, { recursive: true, force: true });
}
