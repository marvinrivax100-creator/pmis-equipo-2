import {buildSnapshot,handleSchedule} from './reports.mjs';
import {reportPdf} from './report-pdf.mjs';

function text(value, label, max, fail) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (!result || result.length > max) fail(`${label} debe tener entre 1 y ${max} caracteres.`);
  return result;
}

export async function handleSprint5({ route, id, action, method, d, url, user, allowed, q, all, db, fail, out, validDate }) {
  const routes = ['briefs', 'revisiones', 'asignaciones', 'indicadores', 'reportes', 'programaciones'];
  if (!routes.includes(route)) return;
  if (route === 'programaciones') return handleSchedule({id,method,d,q,all,allowed,validDate,fail,out});
  const now = new Date().toISOString();

  if (route === 'briefs') {
    if (method === 'GET') {
      return out(await all('SELECT * FROM briefs ORDER BY created DESC'));
    }
    if (!allowed('contenidos')) fail('No tienes permiso para gestionar briefs.', 403);
    if (['PUT', 'DELETE'].includes(method)) {
      if (!id || !await q('SELECT id FROM briefs WHERE id=?', id).first()) fail('Brief no encontrado.', 404);
      if (await q("SELECT id FROM contents WHERE brief_id=? AND (status<>'Borrador' OR ?='DELETE')", id, method).first()) {
        fail('El brief está vinculado a contenido y la acción no está disponible.', 409);
      }
      if (method === 'DELETE') {
        await q('DELETE FROM briefs WHERE id=?', id).run();
        return out({ ok: true });
      }
    }
    if (['POST', 'PUT'].includes(method)) {
      const campaign = await q('SELECT client_id FROM campaigns WHERE id=?', d.campaign_id).first();
      if (!campaign || (d.client_id && campaign.client_id !== d.client_id)) fail('La campaña no corresponde al cliente.');
      const fields = [text(d.title, 'El título', 120, fail), text(d.objective, 'El objetivo', 3000, fail),
        text(d.audience, 'La audiencia', 1000, fail)];
      if (method === 'PUT') {
        if (await q('SELECT id FROM contents WHERE brief_id=? AND campaign_id<>?', id, d.campaign_id).first()) {
          fail('El brief está vinculado a otra campaña.', 409);
        }
        await q('UPDATE briefs SET campaign_id=?,title=?,objective=?,audience=? WHERE id=?', d.campaign_id, ...fields, id).run();
        return out({ id });
      }
      const briefId = crypto.randomUUID();
      await q('INSERT INTO briefs VALUES(?,?,?,?,?,?)', briefId, d.campaign_id, ...fields, now).run();
      return out({ id: briefId }, 201);
    }
  }

  if (route === 'revisiones') {
    const content = await q('SELECT id, status, brief_id FROM contents WHERE id=?', id || '').first();
    if (!content) fail('Contenido no encontrado.', 404);
    if (method === 'GET') {
      return out(await all('SELECT * FROM creative_history WHERE content_id=? ORDER BY id DESC', id));
    }
    if (method === 'POST') {
      const { action } = d;
      if (d.brief_id && content.brief_id !== d.brief_id) fail('El brief no corresponde al contenido.');
      const approval = ['Aprobado', 'Cambios solicitados'].includes(action);
      if (approval ? !allowed('aprobar') : !allowed('contenidos') && !allowed('aprobar')) {
        fail('No tienes permiso para realizar esta acción.', 403);
      }
      const submitted = content.status === 'En revisión';
      const draft = content.status === 'Borrador';
      if (!(draft && ['Versión', 'En revisión'].includes(action)) &&
          !(submitted && ['Comentario', 'Aprobado', 'Cambios solicitados'].includes(action))) {
        fail('La acción no está disponible para el estado actual.');
      }
      if (['Versión', 'En revisión'].includes(action) && !allowed('contenidos')) {
        fail('No tienes permiso para editar contenidos.', 403);
      }
      const detail = ['Versión', 'Comentario', 'Cambios solicitados'].includes(action)
        ? text(d.detail, 'El detalle', 3000, fail)
        : typeof d.detail === 'string' ? d.detail.trim().slice(0, 3000) : '';
      const next = action === 'Cambios solicitados' ? 'Borrador'
        : ['Aprobado', 'En revisión'].includes(action) ? action : content.status;
      const [record] = await db.batch([
        q(`INSERT INTO creative_history(content_id,kind,detail,actor,created)
           SELECT id,?,?,?,? FROM contents WHERE id=? AND status=?`, action, detail, user.name, now, id, content.status),
        q('UPDATE contents SET status=? WHERE id=? AND status=?', next, id, content.status),
      ]);
      if (!record.changes) fail('Otra persona actualizó el contenido. Vuelve a abrirlo.', 409);
      return out({ status: next });
    }
  }

  if (route === 'asignaciones') {
    if (!allowed('asignar')) fail('No tienes permiso para gestionar responsables.', 403);
    if (method === 'GET') {
      return out(await all(`SELECT m.campaign_id,m.user_id,m.role,c.name AS campaign,u.name AS person
        FROM project_members m JOIN users u ON u.id=m.user_id JOIN campaigns c ON c.id=m.campaign_id
        ORDER BY c.name,u.name`));
    }
    if (!id || !await q('SELECT id FROM campaigns WHERE id=?', id).first()) fail('Proyecto no encontrado.', 404);
    if (method === 'PUT') {
      const member = await q('SELECT id FROM users WHERE active=1 AND id=?', d.user_id).first();
      const role = await q('SELECT name FROM roles WHERE name=?', d.role).first();
      if (!member || !role) fail('Selecciona un usuario activo y un rol válido.');
      await q(`INSERT INTO project_members VALUES(?,?,?) ON CONFLICT(campaign_id,user_id)
        DO UPDATE SET role=excluded.role`, id, member.id, role.name).run();
      return out({ ok: true });
    }
    if (method === 'DELETE') {
      await q('DELETE FROM project_members WHERE campaign_id=? AND user_id=?', id, url.searchParams.get('user')).run();
      return out({ ok: true });
    }
  }

  if (route === 'indicadores' && method === 'GET' || route === 'reportes' && method === 'POST') {
    const filters = method === 'GET' ? Object.fromEntries(url.searchParams) : d;
    const { client_id = '', campaign_id = '', from = '', to = '', channel = '' } = filters;
    if (from && !validDate(from) || to && !validDate(to) || from && to && from > to) {
      fail('Selecciona un intervalo de fechas válido.');
    }
    const campaign = campaign_id && await q('SELECT name FROM campaigns WHERE id=? AND (? = \'\' OR client_id=?)',
      campaign_id, client_id, client_id).first();
    if (campaign_id && !campaign) fail('La campaña no corresponde al cliente.');
    const client = client_id && await q('SELECT name FROM clients WHERE id=?', client_id).first();
    if (client_id && !client) fail('Cliente inválido.');
    if (typeof channel !== 'string' || channel.length > 60) fail('Canal inválido.');
    const snapshot = await buildSnapshot(all, {client_id,campaign_id,from,to,channel});
    if (route === 'indicadores') return out(snapshot);
    const context = campaign?.name || client?.name;
    const automaticName = context ? 'Reporte de ' + context : 'Resumen de campañas';
    const name = d.name === undefined || d.name === '' || typeof d.name === 'string' && !d.name.trim()
      ? automaticName.slice(0, 120) : text(d.name, 'El título', 120, fail);
    const reportId = crypto.randomUUID();
    await q('INSERT INTO reports VALUES(?,?,?,?)', reportId, name, now, JSON.stringify(snapshot)).run();
    return out({ id: reportId, name, created: now, snapshot }, 201);
  }

  if (route === 'reportes' && method === 'GET') {
    if (!id) return out(await all('SELECT id,name,created FROM reports ORDER BY created DESC'));
    const report = await q('SELECT * FROM reports WHERE id=?', id).first();
    if (!report) fail('Reporte no encontrado.', 404);
    const saved = { ...report, snapshot: JSON.parse(report.snapshot) };
    if (action === 'pdf') return reportPdf(saved, { inline: url.searchParams.get('vista') === '1' });
    if (action) fail('Operación no disponible.', 404);
    return out(saved);
  }
  fail('Operación no disponible.', 404);
}
