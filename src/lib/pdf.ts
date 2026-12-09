/**
 * PDF reports (jsPDF + jspdf-autotable, loaded only when an export is asked for).
 *
 * Reports print exactly the rows on screen for the chosen filters. The built-in
 * PDF fonts cover Western European text; other scripts print as "?".
 */
import type { jsPDF } from 'jspdf';
import { formatNumber } from './format';
import { axisFormatter, niceTicks } from './scale';

const INK: [number, number, number] = [23, 33, 43];
const INK_2: [number, number, number] = [77, 89, 102];
const LINE: [number, number, number] = [217, 223, 229];
const SERIES: [number, number, number] = [37, 125, 224];
const WARN_BG: [number, number, number] = [255, 240, 210];
const WARN: [number, number, number] = [138, 86, 0];
const MARGIN = 40;

export interface Report {
  doc: jsPDF;
  /** Current vertical position, in points. */
  y: number;
  heading: (text: string) => void;
  paragraph: (text: string) => void;
  facts: (items: ReadonlyArray<readonly [string, string]>) => void;
  /**
   * Numbers print with thousands separators. `numeric` columns (header included) align right;
   * `fit` columns take the width of their longest line instead of wrapping. Use "
" for a second line.
   */
  table: (head: string[], body: Array<Array<string | number>>, columns?: { numeric?: readonly number[]; fit?: readonly number[] }) => void;
  barChart: (title: string, points: ReadonlyArray<{ label: string; value: number }>, unit: string) => void;
  save: (fileName: string) => void;
}

/** Starts a report: title block, filters line and (for demo data) a warning band. */
export async function createReport(options: { title: string; subtitle: string; generatedAt: string; demo?: boolean }): Promise<Report> {
  const [{ jsPDF: JsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new JsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - MARGIN * 2;

  const report: Report = {
    doc,
    y: MARGIN,
    heading(text) {
      ensureSpace(40);
      report.y += 10;
      doc
        .setFont('helvetica', 'bold')
        .setFontSize(13)
        .setTextColor(...INK);
      doc.text(text, MARGIN, report.y);
      report.y += 10;
    },
    paragraph(text) {
      doc
        .setFont('helvetica', 'normal')
        .setFontSize(10)
        .setTextColor(...INK_2);
      const lines = doc.splitTextToSize(text, contentWidth) as string[];
      ensureSpace(lines.length * 13 + 4);
      doc.text(lines, MARGIN, report.y + 10);
      report.y += lines.length * 13 + 6;
    },
    facts(items) {
      const columns = Math.min(4, items.length);
      const width = contentWidth / columns;
      const rows = Math.ceil(items.length / columns);
      ensureSpace(rows * 44 + 8);
      items.forEach(([label, value], i) => {
        const x = MARGIN + (i % columns) * width;
        const y = report.y + Math.floor(i / columns) * 44;
        doc
          .setFont('helvetica', 'bold')
          .setFontSize(17)
          .setTextColor(...INK);
        doc.text(value, x, y + 20);
        doc
          .setFont('helvetica', 'normal')
          .setFontSize(9)
          .setTextColor(...INK_2);
        doc.text(label, x, y + 33);
      });
      report.y += rows * 44 + 6;
    },
    table(head, body, { numeric = [], fit = [] } = {}) {
      const right = new Set(numeric);
      autoTable(doc, {
        head: [head],
        body: body.map((row) => row.map((cell) => (typeof cell === 'number' ? formatNumber(cell, 2) : cell))),
        startY: report.y + 6,
        margin: { left: MARGIN, right: MARGIN, top: MARGIN, bottom: MARGIN + 10 },
        theme: 'striped',
        styles: { font: 'helvetica', fontSize: 9, cellPadding: 4, textColor: INK, lineColor: LINE },
        headStyles: { fillColor: INK, textColor: [255, 255, 255], fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [244, 246, 248] },
        columnStyles: Object.fromEntries(fit.map((i) => [i, { cellWidth: 'wrap' as const }])),
        // columnStyles skip the header row, so alignment is set per cell.
        didParseCell: (data) => {
          if (right.has(data.column.index)) data.cell.styles.halign = 'right';
        },
      });
      report.y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;
    },
    barChart(title, points, unit) {
      if (points.length === 0) return;
      const height = 150;
      ensureSpace(height + 50);
      report.heading(title);
      const top = report.y + 8;
      // The same ticks as the chart on screen: 0 to the first round step above the tallest bar.
      const ticks = niceTicks(0, Math.max(...points.map((p) => p.value), 0), 4);
      const niceMax = ticks[ticks.length - 1] ?? 0;
      const plotLeft = MARGIN + 44;
      const plotWidth = contentWidth - 44;
      const slot = plotWidth / points.length;
      const barWidth = Math.min(24, slot * 0.7);
      doc.setFont('helvetica', 'normal').setFontSize(8);
      const tickLabel = axisFormatter(ticks);
      for (const t of ticks) {
        const y = top + height - (niceMax > 0 ? (t / niceMax) * height : 0);
        doc
          .setDrawColor(...LINE)
          .setLineWidth(0.5)
          .line(plotLeft, y, plotLeft + plotWidth, y);
        doc.setTextColor(...INK_2).text(tickLabel(t), plotLeft - 6, y + 3, { align: 'right' });
      }
      doc.setFillColor(...SERIES);
      points.forEach((p, i) => {
        if (p.value <= 0 || niceMax === 0) return;
        const h = (p.value / niceMax) * height;
        doc.rect(plotLeft + i * slot + (slot - barWidth) / 2, top + height - h, barWidth, h, 'F');
      });
      // First, middle and last period labels.
      const labelled = new Set([0, Math.floor((points.length - 1) / 2), points.length - 1]);
      doc.setTextColor(...INK_2);
      points.forEach((p, i) => {
        if (labelled.has(i)) doc.text(p.label, plotLeft + i * slot + slot / 2, top + height + 12, { align: 'center' });
      });
      doc.text(unit, MARGIN, top - 4);
      report.y = top + height + 24;
    },
    save(fileName) {
      const pages = doc.getNumberOfPages();
      for (let i = 1; i <= pages; i++) {
        doc.setPage(i);
        doc
          .setFont('helvetica', 'normal')
          .setFontSize(8)
          .setTextColor(...INK_2);
        doc.text(`Gym Tracker, ${options.title}`, MARGIN, pageHeight - 20);
        doc.text(`Page ${i} of ${pages}`, pageWidth - MARGIN, pageHeight - 20, { align: 'right' });
      }
      doc.save(fileName);
    },
  };

  function ensureSpace(needed: number) {
    if (report.y + needed > pageHeight - MARGIN - 20) {
      doc.addPage();
      report.y = MARGIN;
    }
  }

  // Title block
  doc
    .setFont('helvetica', 'normal')
    .setFontSize(9)
    .setTextColor(...INK_2);
  doc.text('Gym Tracker', MARGIN, report.y);
  doc
    .setFont('helvetica', 'bold')
    .setFontSize(22)
    .setTextColor(...INK);
  doc.text(options.title, MARGIN, report.y + 24);
  doc
    .setFont('helvetica', 'normal')
    .setFontSize(10)
    .setTextColor(...INK_2);
  const sub = doc.splitTextToSize(options.subtitle, contentWidth) as string[];
  doc.text(sub, MARGIN, report.y + 42);
  report.y += 42 + sub.length * 13;
  doc.setFontSize(8).text(`Generated ${options.generatedAt}`, MARGIN, report.y + 2);
  report.y += 14;

  if (options.demo) {
    doc.setFillColor(...WARN_BG).rect(MARGIN, report.y, contentWidth, 26, 'F');
    doc
      .setFont('helvetica', 'bold')
      .setFontSize(10)
      .setTextColor(...WARN);
    doc.text('Demo data: sample records, not real training results.', MARGIN + 10, report.y + 17);
    report.y += 36;
  }

  doc
    .setDrawColor(...LINE)
    .setLineWidth(0.75)
    .line(MARGIN, report.y, pageWidth - MARGIN, report.y);
  report.y += 8;
  return report;
}

/** "gym-history-2026-12-08.pdf" */
export const pdfFileName = (kind: string, date: string) => `gym-${kind}-${date}.pdf`;
