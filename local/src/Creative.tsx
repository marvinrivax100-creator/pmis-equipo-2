import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';

export type Api = (path: string, body?: unknown, method?: string) => Promise<any>;
export type Option = { id: string; name: string };
export type Campaign = Option & { client_id: string };
type Brief = { id: string; campaign_id: string; title: string; objective: string; audience: string };
type Piece = { id: string; date: string; title: string; campaign: string; campaign_id: string; channel: string; status: string; brief_id: string | null };
type Entry = { id: number; kind: string; detail: string; actor: string; created: string };
const dateFormat = new Intl.DateTimeFormat('es-SV', { dateStyle: 'medium', timeStyle: 'short' });
const months = new Intl.DateTimeFormat('es-SV', { month: 'long', year: 'numeric' });
const weekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export function Creative({ api, campaigns, contents, canCreate, canApprove, reload, firstPiece }: {
  api: Api; campaigns: Campaign[]; contents: Piece[]; canCreate: boolean; canApprove: boolean;
  reload: () => Promise<void>;
  firstPiece?: string;
}) {
  const [month, setMonth] = useState(() => new Date());
  const [briefs, setBriefs] = useState<Brief[]>([]);
  const [form, setForm] = useState<'briefs' | 'contents' | ''>('');
  const [editing, setEditing] = useState<Brief | Piece>();
  const [campaign, setCampaign] = useState('');
  const [selected, setSelected] = useState('');
  const [history, setHistory] = useState<Entry[]>([]);
  const [detail, setDetail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const historyRequest = useRef(0);
  const year = month.getFullYear(), monthIndex = month.getMonth();
  const monthKey = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  const firstDay = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const days = new Date(year, monthIndex + 1, 0).getDate();
  const piece = contents.find(item => item.id === selected);
  const linkedBrief = briefs.find(brief => brief.id === piece?.brief_id);

  useEffect(() => {
    api('briefs').then(setBriefs).catch(error => setError(error.message));
    const first = contents.find(item => item.id === firstPiece);
    if (first) {
      positionMonth(first.date);
      void loadHistory(first.id);
    }
  }, []);

  function positionMonth(day: string) {
    const [year, month] = day.split('-').map(Number);
    setMonth(new Date(year, month - 1, 1));
  }

  function openForm(kind: 'briefs' | 'contents', item?: Brief | Piece) {
    setError('');
    setEditing(item);
    setCampaign(item?.campaign_id || campaigns[0].id);
    setForm(kind);
  }

  async function loadHistory(id: string) {
    const request = ++historyRequest.current;
    setSelected(id);
    setHistory([]);
    setDetail('');
    setError('');
    try {
      const entries = await api('revisiones/' + id);
      if (request === historyRequest.current) setHistory(entries);
    } catch (error) {
      if (request === historyRequest.current) setError((error as Error).message);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      const result = await api(form + (editing ? '/' + editing.id : ''), values, editing ? 'PUT' : 'POST');
      setForm('');
      if (form === 'briefs') setBriefs(await api('briefs'));
      else {
        await reload();
        positionMonth(String(values.date));
        await loadHistory(result.id);
      }
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(kind: 'briefs' | 'contents', item: Brief | Piece) {
    if (!window.confirm('¿Eliminar ' + item.title + '?')) return;
    setBusy(true);
    setError('');
    try {
      await api(kind + '/' + item.id, undefined, 'DELETE');
      setForm('');
      if (kind === 'briefs') setBriefs(await api('briefs'));
      else {
        setSelected('');
        await reload();
      }
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  async function review(action: string) {
    setBusy(true);
    setError('');
    try {
      await api('revisiones/' + selected, { action, detail });
      await reload();
      await loadHistory(selected);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <section className="panel module-panel">
      <div className="module-heading">
        <h3>Calendario editorial</h3>
        {canCreate && <div className="module-actions">
          <button className="secondary" disabled={!campaigns.length} onClick={() => openForm('briefs')}>Nuevo brief</button>
          <button className="primary" disabled={!campaigns.length} onClick={() => openForm('contents')}>Nuevo contenido</button>
        </div>}
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      {form && <form className="module-form" key={form + (editing?.id || '')} onSubmit={save}>
        <label>Campaña<select name="campaign_id" value={campaign} onChange={event => setCampaign(event.target.value)} required>
          {campaigns.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select></label>
        <label>Título<input name="title" maxLength={120} defaultValue={editing?.title} required /></label>
        {form === 'briefs' ? <>
          <label>Objetivo<textarea name="objective" maxLength={3000} defaultValue={editing && 'objective' in editing ? editing.objective : ''} required /></label>
          <label>Audiencia<textarea name="audience" maxLength={1000} defaultValue={editing && 'audience' in editing ? editing.audience : ''} required /></label>
        </> : <>
          <label>Brief<select name="brief_id" key={campaign} defaultValue={editing && 'brief_id' in editing && editing.campaign_id === campaign ? editing.brief_id || '' : ''}><option value="">Sin brief</option>
            {briefs.filter(brief => brief.campaign_id === campaign).map(brief => <option key={brief.id} value={brief.id}>{brief.title}</option>)}
          </select></label>
          <label>Fecha de publicación<input name="date" type="date" defaultValue={editing && 'date' in editing ? editing.date : ''} required /></label>
          <label>Canal<select name="channel" defaultValue={editing && 'channel' in editing ? editing.channel : 'Instagram'}>{['Instagram', 'Facebook', 'TikTok', 'LinkedIn', 'Web'].map(channel => <option key={channel}>{channel}</option>)}</select></label>
        </>}
        <div className="module-actions"><button className="secondary" type="button" onClick={() => setForm('')}>Cancelar</button>
          <button className="primary" disabled={busy}>Guardar {form === 'briefs' ? 'brief' : 'contenido'}</button>
        </div>
      </form>}
      <div className="module-heading month-heading">
        <button className="secondary" onClick={() => setMonth(new Date(year, monthIndex - 1, 1))}>Mes anterior</button>
        <strong aria-live="polite">{months.format(month)}</strong>
        <button className="secondary" onClick={() => setMonth(new Date(year, monthIndex + 1, 1))}>Mes siguiente</button>
      </div>
      <div className="calendar-grid">
        {weekdays.map(day => <strong key={day}>{day}</strong>)}
        {Array.from({ length: firstDay }, (_, index) => <div key={'blank' + index} className="calendar-blank" />)}
        {Array.from({ length: days }, (_, index) => {
          const day = index + 1;
          const date = monthKey + '-' + String(day).padStart(2, '0');
          return <div className="calendar-day" key={date}><time dateTime={date}>{day}</time>
            {contents.filter(content => content.date === date).map(content => <button key={content.id}
              className={content.status === 'Aprobado' ? 'calendar-piece approved' : 'calendar-piece'}
              title={content.title} onClick={() => loadHistory(content.id)}>{content.title}</button>)}
          </div>;
        })}
      </div>
    </section>
    {piece && <section className="panel module-panel">
      <div className="module-heading"><div><h3>{piece.title}</h3><p className="muted">{piece.campaign} · {piece.date}</p></div>
        <span className="badge purple">{piece.status}</span>
      </div>
      {canCreate && piece.status === 'Borrador' && <div className="module-actions">
        <button className="secondary" disabled={busy} onClick={() => openForm('contents', piece)}>Editar contenido</button>
        <button className="secondary" disabled={busy} onClick={() => remove('contents', piece)}>Eliminar borrador</button>
      </div>}
      {linkedBrief && <div className="brief-detail"><strong>{linkedBrief.title}</strong>
        <p>{linkedBrief.objective}</p><p className="muted">Audiencia · {linkedBrief.audience}</p>
      </div>}
      {(piece.status === 'Borrador' && canCreate || piece.status === 'En revisión' && (canCreate || canApprove)) &&
        <div className="module-form">
          <label>Detalle<textarea value={detail} onChange={event => setDetail(event.target.value)} maxLength={3000}
            placeholder={piece.status === 'Borrador' ? 'Describe la versión o pega el enlace del material' : 'Escribe tu comentario o los cambios solicitados'} /></label>
          <div className="module-actions">{piece.status === 'Borrador' ? <>
            <button className="secondary" disabled={busy || !detail.trim()} onClick={() => review('Versión')}>Registrar versión</button>
            <button className="primary" disabled={busy} onClick={() => review('En revisión')}>Enviar a revisión</button>
          </> : <>
            <button className="secondary" disabled={busy || !detail.trim()} onClick={() => review('Comentario')}>Comentar</button>
            {canApprove && <>
              <button className="secondary" disabled={busy || !detail.trim()} onClick={() => review('Cambios solicitados')}>Solicitar cambios</button>
              <button className="primary" disabled={busy} onClick={() => review('Aprobado')}>Aprobar</button>
            </>}
          </>}</div>
        </div>}
      <h4>Historial creativo</h4>
      {history.length ? <ol className="history-list">{history.map(entry => <li key={entry.id}>
        <strong>{entry.kind}</strong><small>{entry.actor} · {dateFormat.format(new Date(entry.created))}</small>
        {entry.detail && <p>{entry.detail}</p>}
      </li>)}</ol> : <p className="muted">Aún no hay eventos para este contenido.</p>}
    </section>}
    <section className="panel module-panel"><h3>Briefs</h3>
      {briefs.length ? <div className="brief-list">{briefs.map(brief => <details key={brief.id}>
        <summary>{brief.title} <span className="muted">· {campaigns.find(campaign => campaign.id === brief.campaign_id)?.name}</span></summary>
        <p>{brief.objective}</p><p className="muted">Audiencia · {brief.audience}</p>
        {canCreate && <div className="module-actions">
          <button className="secondary" disabled={busy || contents.some(piece => piece.brief_id === brief.id && piece.status !== 'Borrador')} onClick={() => openForm('briefs', brief)}>Editar brief</button>
          <button className="secondary" disabled={busy || contents.some(piece => piece.brief_id === brief.id)} onClick={() => remove('briefs', brief)}>Eliminar brief</button>
        </div>}
      </details>)}</div> : <p className="muted">Todavía no hay briefs.</p>}
    </section>
  </>;
}
