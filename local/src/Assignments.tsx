import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { Api, Option } from './Creative';

type Member = { campaign_id: string; user_id: string; campaign: string; person: string; role: string };

export function Assignments({ api, campaigns, people, roles, canAssign }: {
  api: Api; campaigns: Option[]; people: Option[]; roles: string[]; canAssign: boolean;
}) {
  const [members, setMembers] = useState<Member[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('asignaciones').then(setMembers).catch(error => setError(error.message)); }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { campaign_id, user_id, role } = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      await api('asignaciones/' + campaign_id, { user_id, role }, 'PUT');
      setMembers(await api('asignaciones'));
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  async function remove(member: Member) {
    setBusy(true);
    setError('');
    try {
      await api('asignaciones/' + member.campaign_id + '?user=' + encodeURIComponent(member.user_id), undefined, 'DELETE');
      setMembers(await api('asignaciones'));
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  return <section className="panel module-panel">
    <div className="module-heading"><div><h3>Responsables por proyecto</h3><p className="muted">Cada campaña funciona como un proyecto.</p></div></div>
    {canAssign && !!campaigns.length && !!people.length && <form className="module-form" onSubmit={save}>
      <label>Proyecto<select name="campaign_id" required><option value="">Selecciona una campaña</option>
        {campaigns.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
      </select></label>
      <label>Persona<select name="user_id" required><option value="">Selecciona una persona</option>
        {people.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
      </select></label>
      <label>Rol en el proyecto<select name="role" required><option value="">Selecciona un rol</option>
        {roles.map(role => <option key={role}>{role}</option>)}
      </select></label>
      <button className="primary" disabled={busy}>Guardar asignación</button>
    </form>}
    {error && <p className="error" role="alert">{error}</p>}
    {members.length ? <div className="tablewrap"><table>
      <thead><tr><th>Proyecto</th><th>Persona</th><th>Rol en el proyecto</th>{canAssign && <th>Acciones</th>}</tr></thead>
      <tbody>{members.map(member => <tr key={member.campaign_id + member.user_id}>
        <td>{member.campaign}</td><td>{member.person}</td><td>{member.role}</td>
        {canAssign && <td><button className="secondary" disabled={busy} onClick={() => remove(member)}>Quitar</button></td>}
      </tr>)}</tbody>
    </table></div> : <p className="muted">Todavía no hay asignaciones.</p>}
  </section>;
}
