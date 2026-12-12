import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { Api, Campaign, Option } from './Creative';

type CampaignRow = {
  id: string; name: string; client: string; status: string; start: string; end: string;
  budget: number; pieces: number; approved: number;
};
type Snapshot = {
  filters: { client_id: string; campaign_id: string; from: string; to: string };
  campaigns: CampaignRow[];
  trend: { month: string; pieces: number; approved: number }[];
  totals: { campaigns: number; budget: number; pieces: number; approved: number };
};
type ReportSummary = { id: string; name: string; created: string };
type Report = ReportSummary & { snapshot: Snapshot };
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

async function exportReport(report: Report, format: 'csv' | 'xlsx' | 'pdf') {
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
  if (format === 'xlsx') {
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
    return;
  }
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF();
  let y = 21;
  pdf.setFontSize(16);
  const title = pdf.splitTextToSize(report.name, 178);
  pdf.text(title, 16, y);
  y += 7 + title.length * 7;
  pdf.setFontSize(10);
  pdf.text(dateTime.format(new Date(report.created)), 16, y);
  y += 7;
  pdf.text(`Campañas: ${totals.campaigns} | Presupuesto: ${money.format(totals.budget)} | Piezas: ${totals.pieces} | Aprobadas: ${totals.approved}`, 16, y);
  y += 11;
  for (const campaign of campaigns) {
    const lines = pdf.splitTextToSize(`${campaign.name} · ${campaign.client}\n${campaign.start} a ${campaign.end} · ${campaign.status} · ${money.format(campaign.budget)} · ${campaign.approved}/${campaign.pieces} aprobadas`, 178);
    if (y + lines.length * 5 > 280) { pdf.addPage(); y = 21; }
    pdf.text(lines, 16, y);
    y += 5 + lines.length * 5;
  }
  pdf.save(filename + '.pdf');
}

function Indicators({ data }: { data: Snapshot }) {
  const max = Math.max(1, ...data.trend.map(month => month.pieces));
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
    <div className="tablewrap">
      <table><thead><tr><th>Campaña</th><th>Cliente</th><th>Presupuesto</th><th>Piezas</th><th>Aprobadas</th></tr></thead>
        <tbody>{data.campaigns.map(campaign => <tr key={campaign.id}>
          <td>{campaign.name}</td><td>{campaign.client}</td><td>{money.format(campaign.budget)}</td><td>{campaign.pieces}</td><td>{campaign.approved}</td>
        </tr>)}</tbody>
      </table>
      {!data.campaigns.length && <p className="muted">Sin campañas para los filtros actuales.</p>}
    </div>
  </>;
}

export function Reports({ api, clients, campaigns, mode }: {
  api: Api; clients: Option[]; campaigns: Campaign[]; mode: 'kpi' | 'reports';
}) {
  const [client, setClient] = useState('');
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [history, setHistory] = useState<ReportSummary[]>([]);
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isReport = mode === 'reports';
  useEffect(() => {
    const request = isReport ? api('reportes').then(setHistory) : api('indicadores').then(setSnapshot);
    request.catch(error => setError(error.message));
  }, [isReport]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true);
    setError('');
    try {
      if (isReport) {
        const created = await api('reportes', params);
        setReport(created);
        setHistory(await api('reportes'));
      } else {
        setSnapshot(await api('indicadores?' + new URLSearchParams(params)));
      }
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  return <>
    <section className="panel module-panel">
      <h3>{isReport ? 'Generar reporte' : 'Filtros de indicadores'}</h3>
      <form className="module-form" onSubmit={submit}>
        {isReport && <label>Título del reporte<input name="name" maxLength={120} required /></label>}
        <label>Cliente<select name="client_id" value={client} onChange={event => setClient(event.target.value)}>
          <option value="">Todos los clientes</option>{clients.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select></label>
        <label>Campaña<select key={client} name="campaign_id"><option value="">Todas las campañas</option>
          {campaigns.filter(campaign => !client || campaign.client_id === client).map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select></label>
        <label>Desde<input name="from" type="date" /></label>
        <label>Hasta<input name="to" type="date" /></label>
        <button className="primary" disabled={busy}>{isReport ? 'Generar reporte' : 'Aplicar filtros'}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {snapshot && <Indicators data={snapshot} />}
    </section>
    {isReport && <section className="panel module-panel"><h3>Historial de reportes</h3>
      {history.length ? <ul className="history-list">{history.map(item => <li key={item.id}>
        <button className="textbutton" onClick={async () => {
          setError('');
          try { setReport(await api('reportes/' + item.id)); }
          catch (error) { setError((error as Error).message); }
        }}>{item.name}</button>
        <small>{dateTime.format(new Date(item.created))}</small>
      </li>)}</ul> : <p className="muted">Todavía no hay reportes guardados.</p>}
    </section>}
    {isReport && report && <section className="panel module-panel">
      <div className="module-heading"><h3>{report.name}</h3><div className="module-actions">
        {(['pdf', 'xlsx', 'csv'] as const).map(format => <button key={format} className="secondary"
          onClick={() => exportReport(report, format).catch(error => setError(error.message))}>
          Exportar {format === 'xlsx' ? 'Excel' : format.toUpperCase()}
        </button>)}
      </div></div>
      <p className="muted">{dateTime.format(new Date(report.created))}{report.snapshot.filters.from && ' · Desde ' + report.snapshot.filters.from}{report.snapshot.filters.to && ' · Hasta ' + report.snapshot.filters.to}</p>
      <Indicators data={report.snapshot} />
    </section>}
  </>;
}
