const money = new Intl.NumberFormat('es-SV', { style: 'currency', currency: 'USD' });
const dateTime = new Intl.DateTimeFormat('es-SV', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/El_Salvador',
});

export async function reportPdf(report, { inline = false } = {}) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF();
  const { filters, campaigns, totals } = report.snapshot;
  let y = 0;

  function header() {
    pdf.setFillColor('#244c3e');
    pdf.rect(0, 0, 210, 16, 'F');
    pdf.setTextColor('#ffffff');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.text('PMIS · pruebas esit', 16, 10);
    y = 27;
  }

  function paragraph(text, size, bold = false, color = '#20272b') {
    pdf.setFontSize(size);
    const lines = pdf.splitTextToSize(text, 178);
    const height = size * 0.44;
    for (const line of lines) {
      if (y > 274) { pdf.addPage(); header(); }
      pdf.setFontSize(size);
      pdf.setTextColor(color);
      pdf.setFont('helvetica', bold ? 'bold' : 'normal');
      pdf.text(line, 16, y);
      y += height;
    }
    y += 2;
  }

  header();
  paragraph(report.name, 21, true);
  paragraph('Generado el ' + dateTime.format(new Date(report.created)), 10, false, '#4c5b56');
  if (filters.from || filters.to) paragraph(
    [filters.from && 'Desde ' + filters.from, filters.to && 'Hasta ' + filters.to].filter(Boolean).join(' · '), 10);
  if (filters.channel) paragraph('Canal: ' + filters.channel, 10);
  y += 3;
  paragraph('Resumen', 14, true, '#244c3e');
  paragraph(`Campañas: ${totals.campaigns} · Presupuesto: ${money.format(totals.budget)}`, 11);
  paragraph(`Publicaciones: ${totals.pieces} · Aprobadas: ${totals.approved}`, 11);
  y += 3;
  paragraph('Detalle de campañas', 14, true, '#244c3e');
  if (campaigns.length === 0) paragraph('Sin campañas para los filtros seleccionados.', 11);
  for (const campaign of campaigns) {
    if (y > 257) { pdf.addPage(); header(); }
    paragraph(campaign.name + ' · ' + campaign.client, 11, true);
    paragraph(`${campaign.start} a ${campaign.end} · ${campaign.status}`, 10);
    paragraph(`${money.format(campaign.budget)} · ${campaign.approved} de ${campaign.pieces} publicaciones aprobadas`, 10);
    y += 3;
  }

  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor('#4c5b56');
    pdf.text('Página ' + page + ' de ' + pages, 194, 285, { align: 'right' });
  }
  const file = new Uint8Array(pdf.output('arraybuffer'));
  const suffix = report.id.slice(0, 8).replace(/[^a-z0-9]/gi, '');
  return new Response(file, { headers: {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="pruebas-esit-${suffix}.pdf"`,
    'Content-Length': String(file.length),
  } });
}
