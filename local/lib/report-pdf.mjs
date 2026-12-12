const money = new Intl.NumberFormat('es-SV', { style: 'currency', currency: 'USD' });
const number = new Intl.NumberFormat('es-SV');
const dateTime = new Intl.DateTimeFormat('es-SV', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/El_Salvador',
});
const monthLabel = new Intl.DateTimeFormat('es-SV', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const palette = {
  forest: '#153d35', accent: '#b0d9a5', ink: '#192e2a', muted: '#4e6962',
  rule: '#dce7e0', surface: '#f3f7f4', lightBar: '#a8cfc2', darkBar: '#2f6859', white: '#ffffff',
};
const margin = 16;
const width = 178;
const bottom = 269;
const lineHeight = 4.4;
const continuedTableTop = 47;

function shortDate(date) {
  const [year, month, day] = date.split('-');
  return day + '/' + month + '/' + year;
}

function pageParagraph(pdf, title, size, bold = false) {
  pdf.setFont('helvetica', bold ? 'bold' : 'normal');
  pdf.setFontSize(size);
  return pdf.splitTextToSize(title, width);
}

export async function reportPdf(report, { inline = false } = {}) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF();
  const { filters, campaigns, totals } = report.snapshot;
  const trend = report.snapshot.trend || [];
  pdf.setProperties({ title: report.name, subject: 'Reporte de campañas', creator: 'PMIS · pruebas esit' });
  let y = 0;

  function text(value, x, at, size = 10, { bold = false, color = palette.ink, align = 'left' } = {}) {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal');
    pdf.setFontSize(size);
    pdf.setTextColor(color);
    pdf.text(String(value), x, at, { align });
  }

  function fit(textValue, maxWidth, size) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(size);
    const actualWidth = pdf.getTextWidth(textValue);
    return actualWidth > maxWidth ? size * maxWidth / actualWidth : size;
  }

  function box(x, start, boxWidth, height, fill, radius = 0) {
    pdf.setFillColor(fill);
    const corner = Math.min(radius, boxWidth / 2, height / 2);
    if (corner) pdf.roundedRect(x, start, boxWidth, height, corner, corner, 'F');
    else pdf.rect(x, start, boxWidth, height, 'F');
  }

  function masthead() {
    const lines = pageParagraph(pdf, report.name, 25, true);
    const height = 33 + lines.length * 10;
    box(0, 0, 210, height, palette.forest);
    box(margin, 12, 8, 1.5, palette.accent);
    text('PMIS / PRUEBAS ESIT', 28, 14.5, 10, { bold: true, color: palette.white });
    text('REPORTE DE CAMPAÑAS', 194, 14.5, 9, { color: palette.accent, align: 'right' });
    lines.forEach((line, index) => text(line, margin, 31 + index * 10, 25, { bold: true, color: palette.white }));
    y = height + 11;
    const dates = [filters.from && 'Desde ' + shortDate(filters.from), filters.to && 'Hasta ' + shortDate(filters.to)].filter(Boolean).join('  ·  ');
    text(dates || 'Todo el periodo disponible', margin, y, 10, { bold: true });
    text('Generado el ' + dateTime.format(new Date(report.created)), 194, y, 9, { color: palette.muted, align: 'right' });
    y += 8;
    if (filters.channel) {
      for (const line of pageParagraph(pdf, 'Canal: ' + filters.channel, 10)) {
        text(line, margin, y, 10, { color: palette.muted });
        y += lineHeight;
      }
    }
  }

  function heading(label) {
    text(label, margin, y + 5, 15, { bold: true, color: palette.forest });
    y += 12;
  }

  function metrics() {
    heading('Resumen del periodo');
    const rate = totals.pieces ? Math.round(totals.approved * 100 / totals.pieces) : 0;
    const cards = [
      ['Campañas', number.format(totals.campaigns), 'Campañas incluidas'],
      ['Presupuesto', money.format(totals.budget), 'Planificado en USD'],
      ['Publicaciones', number.format(totals.pieces), 'Contenidos programados'],
      ['Aprobación', rate + '%', number.format(totals.approved) + ' de ' + number.format(totals.pieces) + ' aprobadas'],
    ];
    const columnWidth = (width - 12) / cards.length;
    for (const [index, [label, value, detail]] of cards.entries()) {
      const x = margin + index * (columnWidth + 4);
      box(x, y, columnWidth, 31, palette.surface, 2);
      box(x + 4, y + 5, 5, 1, palette.accent);
      text(label, x + 4, y + 11, 9, { color: palette.muted, bold: true });
      text(value, x + 4, y + 20, fit(value, columnWidth - 8, 18), { bold: true });
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      const detailSize = Math.min(8, 8 * (columnWidth - 8) / (pdf.getTextWidth(detail) || 1));
      text(detail, x + 4, y + 26, detailSize, { color: palette.muted });
    }
    y += 41;
  }

  function activity() {
    heading('Actividad editorial por mes');
    const months = trend.slice(-6);
    if (months.length === 0) {
      text('Este periodo no incluye publicaciones.', margin, y + 3, 10, { color: palette.muted });
      y += 15;
      return;
    }
    const max = Math.max(1, ...months.map(month => month.pieces));
    box(margin, y, width, 13 + months.length * 9, palette.surface, 2);
    box(23, y + 5, 4, 3, palette.lightBar, 0.5);
    text('Programadas', 29, y + 7.7, 8, { color: palette.muted });
    box(58, y + 5, 4, 3, palette.darkBar, 0.5);
    text('Aprobadas', 64, y + 7.7, 8, { color: palette.muted });
    months.forEach((month, index) => {
      const at = y + 15 + index * 9;
      const caption = monthLabel.format(new Date(month.month + '-01T00:00:00Z'));
      text(caption, 23, at + 2, 9, { color: palette.ink });
      box(58, at - 2, 106 * month.pieces / max, 2.3, palette.lightBar, 0.4);
      if (month.approved) box(58, at + 1, 106 * month.approved / max, 2.3, palette.darkBar, 0.4);
      text(number.format(month.approved) + ' / ' + number.format(month.pieces), 187, at + 2, 9, { align: 'right', bold: true });
    });
    y += 19 + months.length * 9;
    if (trend.length > months.length) {
      text('Se muestran los seis meses más recientes con publicaciones.', margin, y, 8, { color: palette.muted });
      y += 7;
    }
  }

  function tableHeader() {
    box(margin, y, width, 10, palette.forest, 1.6);
    text('CAMPAÑA / CLIENTE', 20, y + 6.5, 8, { color: palette.white, bold: true });
    text('PERIODO', 86, y + 6.5, 8, { color: palette.white, bold: true });
    text('ESTADO', 113, y + 6.5, 8, { color: palette.white, bold: true });
    text('PRESUPUESTO', 163, y + 6.5, 8, { color: palette.white, bold: true, align: 'right' });
    text('APROBADAS', 190, y + 6.5, 8, { color: palette.white, bold: true, align: 'right' });
    y += 10;
  }

  function tablePage() {
    pdf.addPage();
    box(0, 0, 210, 17, palette.forest);
    text('PMIS / PRUEBAS ESIT', margin, 11, 10, { bold: true, color: palette.white });
    text('REPORTE DE CAMPAÑAS', 194, 11, 9, { color: palette.accent, align: 'right' });
    y = 25;
    heading('Detalle de campañas');
    tableHeader();
  }

  function campaignLines(campaign) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    const names = pdf.splitTextToSize(campaign.name, 63);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    const clientLines = pdf.splitTextToSize(campaign.client, 63);
    return [
      ...names.map(value => ({ value, bold: true, size: 10, color: palette.ink })),
      ...clientLines.map(value => ({ value, bold: false, size: 8.5, color: palette.muted })),
    ];
  }

  function rowHeight(lineCount) {
    return Math.max(17, lineCount * lineHeight + 7);
  }

  function campaignRow(campaign, index, lines) {
    const fullHeight = rowHeight(lines.length);
    if (fullHeight <= bottom - continuedTableTop && y + fullHeight > bottom) tablePage();

    let offset = 0;
    while (offset < lines.length) {
      if (y + 17 > bottom) tablePage();
      const capacity = Math.floor((bottom - y - 7) / lineHeight);
      const segment = lines.slice(offset, offset + capacity);
      const height = rowHeight(segment.length);
      box(margin, y, width, height, index % 2 ? palette.white : palette.surface);
      segment.forEach((line, i) => text(line.value, 20, y + 6 + i * lineHeight, line.size, line));
      if (offset === 0) {
        text(shortDate(campaign.start), 86, y + 6, 8, { color: palette.muted });
        text(shortDate(campaign.end), 86, y + 10.4, 8, { color: palette.muted });
        text(campaign.status, 113, y + 6, 8.5);
        const budget = money.format(campaign.budget);
        text(budget, 163, y + 6, fit(budget, 30, 9), { align: 'right', bold: true });
        text(number.format(campaign.approved) + ' / ' + number.format(campaign.pieces), 190, y + 6, 9, { align: 'right', bold: true });
      }
      y += height;
      offset += segment.length;
    }
  }

  masthead();
  metrics();
  activity();
  if (campaigns.length === 0) {
    heading('Detalle de campañas');
    text('No hay campañas para los filtros seleccionados.', margin, y + 3, 10, { color: palette.muted });
  } else {
    const firstRow = campaignLines(campaigns[0]);
    if (y + 22 + Math.min(rowHeight(firstRow.length), bottom - continuedTableTop) > bottom) tablePage();
    else {
      heading('Detalle de campañas');
      tableHeader();
    }
    campaigns.forEach((campaign, index) => campaignRow(campaign, index, index === 0 ? firstRow : campaignLines(campaign)));
  }

  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page);
    pdf.setDrawColor(palette.rule);
    pdf.line(margin, 279, 194, 279);
    text('PMIS · Equipo 2', margin, 286, 8, { color: palette.muted });
    text('Página ' + page + ' de ' + pages, 194, 286, 8, { color: palette.muted, align: 'right' });
  }

  const file = new Uint8Array(pdf.output('arraybuffer'));
  const suffix = report.id.slice(0, 8).replace(/[^a-z0-9]/gi, '');
  return new Response(file, { headers: {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="pruebas-esit-${suffix}.pdf"`,
    'Content-Length': String(file.length),
  } });
}
