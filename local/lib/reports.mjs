const cadence = ['daily', 'weekly', 'monthly'];
const reportZone = 'America/El_Salvador';
const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: reportZone, year: 'numeric', month: '2-digit', day: '2-digit',
});

function asDate(key) {
  return new Date(key + 'T00:00:00Z');
}

function dayBefore(key) {
  const date = asDate(key);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function shiftOccurrence(key, frequency, anchor, direction) {
  const date = asDate(key);
  if (frequency === 'monthly') {
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + direction);
    const last = new Date(date);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    date.setUTCDate(Math.min(anchor, last.getUTCDate()));
  } else {
    date.setUTCDate(date.getUTCDate() + direction * (frequency === 'weekly' ? 7 : 1));
  }
  return date.toISOString().slice(0, 10);
}

function dayInReportZone(now) {
  const parts = Object.fromEntries(dateFormat.formatToParts(now).map(part => [part.type, part.value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
}

export async function buildSnapshot(all, { client_id = '', campaign_id = '', from = '', to = '', channel = '' }) {
  const campaigns = await all(`SELECT c.id,c.name,c.status,c.start,c.end,c.budget,cl.name AS client,
      COUNT(co.id) AS pieces,SUM(CASE WHEN co.status='Aprobado' THEN 1 ELSE 0 END) AS approved
    FROM campaigns c JOIN clients cl ON cl.id=c.client_id
    LEFT JOIN contents co ON co.campaign_id=c.id AND (?='' OR co.date>=?) AND (?='' OR co.date<=?) AND (?='' OR co.channel=?)
    WHERE (?='' OR c.client_id=?) AND (?='' OR c.id=?) AND (?='' OR c.end>=?) AND (?='' OR c.start<=?)
    GROUP BY c.id ORDER BY c.start,c.name`, from, from, to, to, channel, channel,
    client_id, client_id, campaign_id, campaign_id, from, from, to, to);
  const groups = await all(`SELECT substr(co.date,1,7) AS month,co.channel,COUNT(*) AS pieces,
      SUM(CASE WHEN co.status='Aprobado' THEN 1 ELSE 0 END) AS approved
    FROM contents co JOIN campaigns c ON c.id=co.campaign_id
    WHERE (?='' OR c.client_id=?) AND (?='' OR c.id=?) AND (?='' OR co.date>=?) AND (?='' OR co.date<=?)
    AND (?='' OR c.end>=?) AND (?='' OR c.start<=?) AND (?='' OR co.channel=?)
    GROUP BY month,co.channel ORDER BY month,co.channel`, client_id, client_id, campaign_id, campaign_id,
    from, from, to, to, from, from, to, to, channel, channel);
  const months = new Map();
  const channels = new Map();
  for (const group of groups) {
    const month = months.get(group.month) || { month: group.month, pieces: 0, approved: 0 };
    const byChannel = channels.get(group.channel) || { channel: group.channel, pieces: 0, approved: 0 };
    month.pieces += group.pieces;
    month.approved += group.approved;
    byChannel.pieces += group.pieces;
    byChannel.approved += group.approved;
    months.set(group.month, month);
    channels.set(group.channel, byChannel);
  }
  const totals = campaigns.reduce((sum, c) => ({
    campaigns: sum.campaigns + 1, budget: sum.budget + c.budget,
    pieces: sum.pieces + c.pieces, approved: sum.approved + c.approved,
  }), { campaigns: 0, budget: 0, pieces: 0, approved: 0 });
  return {
    filters: { client_id, campaign_id, from, to, channel }, campaigns,
    trend: [...months.values()], channels: [...channels.values()], totals,
  };
}

async function scheduledSnapshot(all, schedule, day, anchor) {
  return buildSnapshot(all, {
    client_id: schedule.client_id || '', campaign_id: schedule.campaign_id || '',
    from: shiftOccurrence(day, schedule.frequency, anchor, -1), to: dayBefore(day),
  });
}

export async function handleSchedule({ id, method, d, q, all, allowed, validDate, fail, out }) {
  if (!allowed('programar')) fail('No tienes permiso para programar reportes.', 403);
  if (method === 'GET') return out(await all(`SELECT s.*,c.name AS client,p.name AS campaign
    FROM report_schedules s LEFT JOIN clients c ON c.id=s.client_id LEFT JOIN campaigns p ON p.id=s.campaign_id
    ORDER BY next_day,name`));
  if (method === 'DELETE' && id) {
    const result = await q('DELETE FROM report_schedules WHERE id=?', id).run();
    if (!result.changes) fail('Programación no encontrada.', 404);
    return out({ ok: true });
  }
  if (method !== 'POST') fail('Operación no disponible.', 404);
  if (id && d.action === 'run') {
    const schedule = await q('SELECT * FROM report_schedules WHERE id=?', id).first();
    if (!schedule) fail('Programación no encontrada.', 404);
    const now = new Date();
    const today = dayInReportZone(now);
    const reportId = id + ':' + today;
    const anchor = Number((today === schedule.next_day ? schedule.first_day : today).slice(8));
    const snapshot = await scheduledSnapshot(all, schedule, today, anchor);
    const written = await q(`INSERT OR IGNORE INTO reports
      SELECT ?,?,?,? FROM report_schedules WHERE id=?`,
    reportId, schedule.name + ' · ' + today, now.toISOString(), JSON.stringify(snapshot), id).run();
    const saved = await q('SELECT * FROM reports WHERE id=?', reportId).first();
    if (!saved) fail('Programación no encontrada.', 404);
    return out({ ...saved, snapshot: JSON.parse(saved.snapshot), alreadyGenerated: !written.changes }, written.changes ? 201 : 200);
  }
  if (id) fail('Operación no disponible.', 404);
  const name = typeof d.name === 'string' ? d.name.trim() : '';
  const first = d.first_day;
  if (!name || name.length > 120 || !validDate(first) || first < dayInReportZone(new Date()) ||
    !cadence.includes(d.frequency)) fail('Indica un título, una frecuencia y una fecha de inicio vigente.');
  const clientId = d.client_id || null;
  const campaignId = d.campaign_id || null;
  if (clientId && !await q('SELECT id FROM clients WHERE id=?', clientId).first()) fail('Cliente inválido.');
  if (campaignId && !await q('SELECT id FROM campaigns WHERE id=? AND (? IS NULL OR client_id=?)',
    campaignId, clientId, clientId).first()) fail('La campaña no corresponde al cliente.');
  const scheduleId = crypto.randomUUID();
  await q('INSERT INTO report_schedules VALUES(?,?,?,?,?,?,?)',
    scheduleId, name, clientId, campaignId, d.frequency, first, first).run();
  return out({ id: scheduleId }, 201);
}

export async function generateDueReports(db, now = new Date()) {
  const q = (sql, ...params) => db.prepare(sql).bind(...params);
  const all = async (sql, ...params) => (await q(sql, ...params).all()).results;
  const today = dayInReportZone(now);
  const pending = await all('SELECT * FROM report_schedules WHERE next_day<=? ORDER BY next_day LIMIT 50', today);
  for (const schedule of pending) {
    const day = schedule.next_day;
    const anchor = Number(schedule.first_day.slice(8));
    const snapshot = await scheduledSnapshot(all, schedule, day, anchor);
    await db.batch([
      q(`INSERT OR IGNORE INTO reports
         SELECT ?,?,?,? FROM report_schedules WHERE id=? AND next_day=?`,
      schedule.id + ':' + day, schedule.name + ' · ' + day, now.toISOString(),
      JSON.stringify(snapshot), schedule.id, day),
      q('UPDATE report_schedules SET next_day=? WHERE id=? AND next_day=?',
        shiftOccurrence(day, schedule.frequency, anchor, 1), schedule.id, day),
    ]);
  }
}
