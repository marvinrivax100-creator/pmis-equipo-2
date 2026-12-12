const emailPattern = /^\S+@\S+\.\S+$/;

async function tokenHash(token) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Buffer.from(bytes).toString('hex');
}

export async function handlePasswordReset({ route, method, d, q, db, fail, out, hash, demoEmail }) {
  if (method !== 'POST') return;
  if (route === 'reset-request') {
    const email = typeof d.email === 'string' ? d.email.trim().toLowerCase() : '';
    if (!emailPattern.test(email)) fail('Escribe un correo válido.');
    await q(`INSERT OR IGNORE INTO password_resets(user_id,requested_at)
      SELECT id,? FROM users WHERE email=? AND email<>? AND active=1`,
    new Date().toISOString(), email, demoEmail).run();
    return out({ ok: true }, 202);
  }
  if (route !== 'reset-password') return;
  if (typeof d.token !== 'string' || !/^[a-f0-9]{64}$/.test(d.token)) fail('El enlace no es válido o ha vencido.');
  if (typeof d.password !== 'string' || d.password.length < 12 || d.password.length > 128) {
    fail('La contraseña debe tener entre 12 y 128 caracteres.');
  }
  const digest = await tokenHash(d.token);
  const reset = await q(`SELECT r.user_id FROM password_resets r JOIN users u ON r.user_id=u.id
    WHERE r.token_hash=? AND r.expires>? AND u.active=1`, digest, Date.now()).first();
  if (!reset) fail('El enlace no es válido o ha vencido.');
  const password = await hash(d.password);
  const now = Date.now();
  const [changed] = await db.batch([
    q(`UPDATE users SET password=? WHERE id=? AND active=1 AND EXISTS
      (SELECT 1 FROM password_resets WHERE user_id=? AND token_hash=? AND expires>?)`,
    password, reset.user_id, reset.user_id, digest, now),
    q(`DELETE FROM sessions WHERE user_id=? AND EXISTS (SELECT 1 FROM password_resets
      WHERE user_id=? AND token_hash=? AND expires>?)`, reset.user_id, reset.user_id, digest, now),
    q('DELETE FROM password_resets WHERE user_id=? AND token_hash=? AND expires>?', reset.user_id, digest, now),
  ]);
  if (!changed.changes) fail('El enlace no es válido o ha vencido.');
  return out({ ok: true });
}

export async function manageAccount({ id, method, d, user, q, db, fail, out, log, roles, demoEmail }) {
  if (!id || !['PUT', 'DELETE', 'POST'].includes(method)) return;
  const target = await q('SELECT id,name,email,role,active FROM users WHERE id=?', id).first();
  if (!target) fail('Usuario no encontrado.', 404);
  if (target.role === 'Administrador' && user.role !== 'Administrador') fail('Solo el administrador puede modificar esa cuenta.', 403);

  if (method === 'POST' && d.action === 'reset') {
    if (!target.active || target.email === demoEmail) fail('El usuario debe tener una cuenta activa.');
    const token = (crypto.randomUUID() + crypto.randomUUID()).replaceAll('-', '');
    const digest = await tokenHash(token);
    await q(`INSERT INTO password_resets VALUES (?,?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET requested_at=excluded.requested_at,
      token_hash=excluded.token_hash,expires=excluded.expires`,
    id, new Date().toISOString(), digest, Date.now() + 60 * 60_000).run();
    await log('Enlace de recuperación generado para ' + target.name, user.name);
    return out({ token });
  }

  if (id === user.id) fail('No puedes desactivar ni cambiar tu propio rol.');
  if (method === 'DELETE') {
    await db.batch([
      q('DELETE FROM sessions WHERE user_id=?', id),
      q('DELETE FROM users WHERE id=?', id),
    ]);
    await log('Usuario eliminado: ' + target.name, user.name);
    return out({ ok: true });
  }
  if (method !== 'PUT') return;
  const { role = target.role, active = target.active, name = target.name, email = target.email } = d;
  if (!roles.includes(role)) fail('Rol inválido.');
  if (role === 'Administrador' && user.role !== 'Administrador') fail('Solo el administrador puede asignar ese rol.', 403);
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 120 ||
      typeof email !== 'string' || !emailPattern.test(email.trim()) || email.trim().length > 254 ||
      ![0, 1, true, false].includes(active)) fail('Revisa el nombre, el correo y el estado.');
  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail === demoEmail && target.email !== demoEmail) fail('Este correo está reservado.');
  const commands = [q('UPDATE users SET name=?,email=?,role=?,active=? WHERE id=?', name.trim(), normalizedEmail, role, active ? 1 : 0, id)];
  if (!active || normalizedEmail !== target.email) {
    commands.push(q('DELETE FROM sessions WHERE user_id=?', id), q('DELETE FROM password_resets WHERE user_id=?', id));
  }
  await db.batch(commands);
  await log('Permisos de usuario actualizados', user.name);
  return out({ ok: true });
}
