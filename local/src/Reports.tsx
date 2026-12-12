import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { Api, Campaign, Option } from './Creative';
import { calendarDay, offsetDay } from './dates';
import ReportPdfPreview from './ReportPdfPreview';

type CampaignRow = {
  id: string; name: string; client: string; status: string; start: string; end: string;
  budget: number; pieces: number; approved: number;
};
type Snapshot = {
  filters: { client_id: string; campaign_id: string; from: string; to: string; channel?: string };
  campaigns: CampaignRow[];
  trend: { month: string; pieces: number; approved: number }[];
  channels?: { channel: string; pieces: number; approved: number }[];
  totals: { campaigns: number; budget: number; pieces: number; approved: number };
};
type ReportSummary = { id: string; name: string; created: string };
type Report = ReportSummary & { snapshot: Snapshot; alreadyGenerated?: boolean };
const money = new Intl.NumberFormat('es-SV', { style: 'currency', currency: 'USD' });
const dateTime = new Intl.DateTimeFormat('es-SV', { dateStyle: 'medium', timeStyle: 'short' });
const columns = ['Campaña', 'Cliente', 'Inicio', 'Fin', 'Estado', 'Presupuesto (USD)', 'Piezas', 'Aprobadas'];

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportReport(report: Report, format: 'csv' | 'xlsx') {
  const { campaigns, totals } = report.snapshot;
  const rows = campaigns.map(c => [c.name, c.client, c.start, c.end, c.status, c.budget, c.pieces, c.approved]);
  const filename = 'pruebas-esit-' + report.id.slice(0, 8);
  if (format === 'csv') {
    const escaped = [columns, ...rows].map(row => row.map(value => {
      const text = typeof value === 'string' && /^[\s]*[=+@-]/.test(value) ? "'" + value : String(value);
      return '"' + text.replaceAll('"', '""') + '"';
    }).join(',')).join('\r\n');
    download(new Blob(['\uFEFF', escaped], { type: 'text/csv;charset=utf-8' }), filename + '.csv');
    return;
  }
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Campañas');
  sheet.addRow([report.name, dateTime.format(new Date(report.created))]);
  sheet.addRow(['Total', totals.campaigns, 'Presupuesto', totals.budget, 'Piezas', totals.pieces, 'Aprobadas', totals.approved]);
  sheet.addRow(columns).font = { bold: true };
  sheet.addRows(rows);
  sheet.columns.forEach(column => { column.width = 22; });
  const bytes = await workbook.xlsx.writeBuffer();
  download(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), filename + '.xlsx');
}

function Indicators({ data }: { data: Snapshot }) {
  const max = Math.max(1, ...data.trend.map(month => month.pieces));
  const [selected, setSelected] = useState('');
  const campaignDetail = data.campaigns.find(campaign => campaign.id === selected);
  return <>
    <dl className="module-metrics">
      <div><dt>Campañas</dt><dd>{data.totals.campaigns}</dd></div>
      <div><dt>Presupuesto planificado</dt><dd>{money.format(data.totals.budget)}</dd></div>
      <div><dt>Contenidos</dt><dd>{data.totals.pieces}</dd></div>
      <div><dt>Tasa de aprobación</dt><dd>{data.totals.pieces ? Math.round(data.totals.approved / data.totals.pieces * 100) : 0}%</dd></div>
    </dl>
    <h4>Contenido programado y aprobado por mes</h4>
    {data.trend.length ? <ul className="chart-bars">{data.trend.map(month => <li key={month.month}>
      <span>{month.month}</span><div className="chart-track" aria-hidden="true">
        <span style={{ width: month.pieces / max * 100 + '%' }} />
        <span style={{ width: month.approved / max * 100 + '%' }} />
      </div><small>{month.approved} de {month.pieces} aprobados</small>
    </li>)}</ul> : <p className="muted">Sin contenidos en el periodo seleccionado.</p>}
    {!!data.channels?.length && <div className="tablewrap">
      <table><caption>Resultados por canal</caption><thead><tr><th>Canal</th><th>Piezas</th><th>Aprobadas</th></tr></thead>
        <tbody>{data.channels.map(channel => <tr key={channel.channel}><td>{channel.channel}</td><td>{channel.pieces}</td><td>{channel.approved}</td></tr>)}</tbody>
      </table>
    </div>}
    <div className="tablewrap">
      <table><thead><tr><th>Campaña</th><th>Cliente</th><th>Presupuesto</th><th>Piezas</th><th>Aprobadas</th></tr></thead>
        <tbody>{data.campaigns.map(campaign => <tr key={campaign.id}>
          <td><button className="textbutton" onClick={() => setSelected(campaign.id)}>{campaign.name}</button></td>
          <td>{campaign.client}</td><td>{money.format(campaign.budget)}</td><td>{campaign.pieces}</td><td>{campaign.approved}</td>
        </tr>)}</tbody>
      </table>
      {!data.campaigns.length && <p className="muted">Sin campañas para los filtros actuales.</p>}
    </div>
    {campaignDetail && <section className="campaign-detail">
      <h4>{campaignDetail.name} · {campaignDetail.client}</h4>
      <p>{campaignDetail.approved} de {campaignDetail.pieces} piezas aprobadas</p>
      <progress aria-label="Piezas aprobadas" value={campaignDetail.approved} max={Math.max(1, campaignDetail.pieces)} />
      <p className="muted">{campaignDetail.start} a {campaignDetail.end} · {campaignDetail.status}</p>
    </section>}
  </>;
}

type Schedule = { id: string; name: string; frequency: string; next_day: string; client?: string; campaign?: string };
const frequencies = { daily: 'Diaria', weekly: 'Semanal', monthly: 'Mensual' };
function ReportSchedules({ api, clients, campaigns, onReport }: {
  api: Api; clients: Option[]; campaigns: Campaign[]; onReport: (report: Report) => void;
}) {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [client, setClient] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function refresh() { setSchedules(await api('programaciones')); }
  useEffect(() => {
    refresh().catch(error => setError(error.message));
    const timer = setInterval(() => { refresh().catch(() => {}); }, 30_000);
    return () => clearInterval(timer);
  }, []);

  async function schedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError('');
    try {
      await api('programaciones', fields);
      form.reset();
      setClient('');
      await refresh();
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  async function cancel(id: string) {
    setBusy(true);
    setError('');
    try {
      await api('programaciones/' + id, undefined, 'DELETE');
      await refresh();
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  async function run(id: string) {
    setBusy(true);
    setError('');
    try { onReport(await api('programaciones/' + id, { action: 'run' })); }
    catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  return <section className="panel module-panel">
    <h3>Reportes periódicos</h3>
    <p className="muted">El sistema guarda el reporte del periodo anterior en el historial. Las fechas usan la hora de El Salvador.</p>
    <form className="module-form" onSubmit={schedule}>
      <label>Título de la programación<input name="name" maxLength={120} required /></label>
      <label>Frecuencia<select name="frequency" defaultValue="weekly">
        {Object.entries(frequencies).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Primer día de generación<input type="date" min={calendarDay()} name="first_day" required /></label>
      <label>Cliente de la programación<select name="client_id" value={client} onChange={event => setClient(event.target.value)}>
        <option value="">Todos</option>{clients.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
      </select></label>
      <label>Campaña de la programación<select key={client} name="campaign_id"><option value="">Todas</option>
        {campaigns.filter(campaign => !client || campaign.client_id === client).map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
      </select></label>
      <button className="primary" disabled={busy}>Programar reporte</button>
    </form>
    {error && <p className="error" role="alert">{error}</p>}
    {schedules.length ? <ul className="history-list">{schedules.map(item => <li className="module-heading" key={item.id}>
      <div><strong>{item.name}</strong><small>{frequencies[item.frequency as keyof typeof frequencies]} · Próximo {item.next_day}
      {item.client && ' · ' + item.client}{item.campaign && ' · ' + item.campaign}</small></div>
      <div className="module-actions">
        <button className="secondary" disabled={busy} onClick={() => run(item.id)}>Generar ahora</button>
        <button className="secondary" disabled={busy} onClick={() => cancel(item.id)}>Cancelar programación</button>
      </div>
    </li>)}</ul> : <p className="muted">No hay reportes programados.</p>}
  </section>;
}

export function Reports({ api, clients, campaigns, mode, canSchedule }: {
  api: Api; clients: Option[]; campaigns: Campaign[]; mode: 'kpi' | 'reports'; canSchedule?: boolean;
}) {
  const [client, setClient] = useState('');
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [history, setHistory] = useState<ReportSummary[]>([]);
  const [report, setReport] = useState<Report>();
  const [showPdf, setShowPdf] = useState(false);
  const [opening, setOpening] = useState('');
  const [reportNotice, setReportNotice] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [exportError, setExportError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const reportHeading = useRef<HTMLHeadingElement>(null);
  const isReport = mode === 'reports';
  const pdfUrl = report ? '/api/pmis/reportes/' + encodeURIComponent(report.id) + '/pdf' : '';
  useEffect(() => {
    const request = isReport ? api('reportes').then(setHistory) : api('indicadores').then(setSnapshot);
    request.catch(error => setError(error.message));
    if (isReport) {
      const timer = setInterval(() => { api('reportes').then(setHistory).catch(() => {}); }, 30_000);
      return () => clearInterval(timer);
    }
  }, [isReport]);

  useEffect(() => {
    if (!report) return;
    reportHeading.current?.focus({ preventScroll: true });
    reportHeading.current?.scrollIntoView({ block: 'start' });
  }, [report]);

  function showGenerated(result: Report) {
    setExportError('');
    setShowPdf(false);
    setReportNotice(result.alreadyGenerated ? 'La programación ya tiene un reporte guardado para hoy.' : 'Reporte generado y guardado en el historial.');
    setReport(result);
    setHistory(items => [result, ...items.filter(item => item.id !== result.id)]);
  }

  async function openReport(id: string) {
    setOpening(id);
    setError('');
    setExportError('');
    setReportNotice('');
    setShowPdf(false);
    try { setReport(await api('reportes/' + encodeURIComponent(id))); }
    catch (error) { setError((error as Error).message); }
    finally { setOpening(''); }
  }

  const today = calendarDay();
  const [year, month] = today.split('-').map(Number);
  const monthStart = today.slice(0, 7) + '-01';
  const monthEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  const presets = [
    { label: 'Últimos 7 días', from: offsetDay(today, -6), to: today },
    { label: 'Este mes', from: monthStart, to: monthEnd },
    { label: 'Todo el periodo', from: '', to: '' },
  ];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true);
    setError('');
    try {
      if (isReport) {
        showGenerated(await api('reportes', params));
      } else {
        setSnapshot(await api('indicadores?' + new URLSearchParams(params)));
      }
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  return <>
    <section className="panel module-panel">
      <div className="module-heading">
        <h3>{isReport ? 'Nuevo reporte' : 'Filtros de indicadores'}</h3>
        {isReport && history.length > 0 && <button className="secondary" disabled={Boolean(opening) || busy}
          onClick={() => openReport(history[0].id)}>{opening === history[0].id ? 'Abriendo…' : 'Ver último reporte'}</button>}
      </div>
      <div className="module-actions" aria-label="Periodos rápidos">
        {presets.map(period => <button type="button" className="secondary period-button" key={period.label}
          aria-pressed={from === period.from && to === period.to}
          onClick={() => { setFrom(period.from); setTo(period.to); }}>{period.label}</button>)}
      </div>
      <form className="module-form" onSubmit={submit}>
        {isReport && <label>Título del reporte<input name="name" maxLength={120} placeholder="Se completa automáticamente" /></label>}
        <label>Cliente<select name="client_id" value={client} onChange={event => setClient(event.target.value)}>
          <option value="">Todos los clientes</option>{clients.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select></label>
        <label>Campaña<select key={client} name="campaign_id"><option value="">Todas las campañas</option>
          {campaigns.filter(campaign => !client || campaign.client_id === client).map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select></label>
        <label>Desde<input name="from" type="date" value={from} onChange={event => setFrom(event.target.value)} /></label>
        <label>Hasta<input name="to" type="date" value={to} onChange={event => setTo(event.target.value)} /></label>
        <label>Canal<select name="channel"><option value="">Todos los canales</option>
          {['Instagram', 'Facebook', 'TikTok', 'LinkedIn', 'Web'].map(channel => <option key={channel}>{channel}</option>)}
        </select></label>
        <button className="primary" disabled={busy}>{isReport ? (busy ? 'Generando…' : 'Generar reporte') : 'Aplicar filtros'}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {snapshot && <Indicators data={snapshot} />}
    </section>
    {isReport && report && <section className="panel module-panel">
      <div className="module-heading"><h3 className="report-result-heading" ref={reportHeading} tabIndex={-1}>{report.name}</h3><div className="module-actions">
        <button className="primary" aria-expanded={showPdf} onClick={() => setShowPdf(!showPdf)}>{showPdf ? 'Cerrar vista del PDF' : 'Ver PDF'}</button>
        <a className="secondary report-download" href={pdfUrl} onClick={() => setShowPdf(true)}>Descargar PDF</a>
        {(['xlsx', 'csv'] as const).map(format => <button key={format} className="secondary"
          onClick={() => {
            setExportError('');
            exportReport(report, format).catch(error => setExportError(error.message));
          }}>
          Exportar {format === 'xlsx' ? 'Excel' : format.toUpperCase()}
        </button>)}
      </div></div>
      {showPdf && <>
        <p className="muted">Si el navegador integrado no guarda el archivo, <a href={pdfUrl + '?vista=1'} target="_blank" rel="noopener noreferrer">abre el PDF en otra pestaña</a> y usa la opción de descarga del visor.</p>
        <ReportPdfPreview key={report.id} url={pdfUrl} />
      </>}
      {reportNotice && <p className="report-saved" role="status">{reportNotice}</p>}
      {exportError && <p className="error" role="alert">{exportError}</p>}
      <p className="muted">{dateTime.format(new Date(report.created))}{report.snapshot.filters.from && ' · Desde ' + report.snapshot.filters.from}{report.snapshot.filters.to && ' · Hasta ' + report.snapshot.filters.to}</p>
      {report.snapshot.totals.pieces === 0 && <p className="report-range-note">Los filtros seleccionados no incluyen publicaciones. Amplía el rango de fechas o elige «Todos los canales».</p>}
      <Indicators data={report.snapshot} />
    </section>}
    {isReport && <section className="panel module-panel"><h3>Historial de reportes</h3>
      {history.length ? <ul className="history-list">{history.map(item => <li key={item.id} className="module-heading">
        <div><strong>{item.name}</strong><small>{dateTime.format(new Date(item.created))}</small></div>
        <button className="secondary" aria-label={'Ver reporte ' + item.name}
          disabled={Boolean(opening) || busy} onClick={() => openReport(item.id)}>
          {opening === item.id ? 'Abriendo…' : 'Ver reporte'}
        </button>
      </li>)}</ul> : <p className="muted">Todavía no hay reportes guardados.</p>}
    </section>}
    {isReport && canSchedule && <ReportSchedules api={api} clients={clients} campaigns={campaigns} onReport={showGenerated}/>}
  </>;
}
