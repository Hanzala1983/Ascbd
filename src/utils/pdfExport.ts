import { jsPDF } from 'jspdf';
import {
  AppLang,
  CompanySettings,
  Designation,
  PayrollRowCalculated,
  formatAmount,
  formatAmountOrEmpty,
} from '../types/payroll';
import {
  formatMonthYearByLang,
  formatSerialNumber,
  getDesignationLabel,
  getLocalizedSampleText,
  localizeDigits,
} from './i18n';

export interface PayrollTotalsSummary {
  basicSalary: number;
  overtime: number;
  allowance: number;
  replacementDuty: number;
  bonus: number;
  replacementDeduction: number;
  otherDeduction: number;
  netSalary: number;
}

export type PdfColumnKey =
  | 'sl'
  | 'cardNo'
  | 'designation'
  | 'name'
  | 'basicSalary'
  | 'overtime'
  | 'replacementDuty'
  | 'replacementDeduction'
  | 'bonus'
  | 'allowance'
  | 'otherDeduction'
  | 'netSalary'
  | 'signature'
  | 'remarks';

export type PdfVisibleColumns = Record<PdfColumnKey, boolean>;

export interface PdfExportParams {
  rows: PayrollRowCalculated[];
  totals: PayrollTotalsSummary;
  displaySettings: CompanySettings;
  monthKey: string;
  roleFilter: 'all' | Designation;
  activeSignatures: { key: string; label: string }[];
  lang: AppLang;
  periodTitle?: string;
  fileSlug?: string;
  serialNumbers?: number[];
  visibleColumns?: Partial<PdfVisibleColumns>;
}

const FONT_STACK =
  "'Noto Sans Bengali', system-ui, -apple-system, 'Roboto', sans-serif";

/**
 * Triggers a browser download reliably on desktop & mobile (Android Chrome/WebView),
 * delaying Blob URL revocation so the browser download manager never loses the file.
 */
export function triggerSafeDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();

  window.setTimeout(() => {
    if (link.parentNode) {
      link.parentNode.removeChild(link);
    }
  }, 500);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}

export function exportPayrollCsv({
  rows,
  totals,
  displaySettings,
  monthKey,
  lang,
  fileSlug,
  serialNumbers,
  visibleColumns,
}: Pick<
  PdfExportParams,
  | 'rows'
  | 'totals'
  | 'displaySettings'
  | 'monthKey'
  | 'lang'
  | 'fileSlug'
  | 'serialNumbers'
  | 'visibleColumns'
>): void {
  const isEn = lang === 'en';
  const csvNum = (val: number): string | number =>
    Math.round(val) === 0 ? '' : val;

  const allCsvColumns: {
    key: PdfColumnKey;
    header: string;
    getValue: (row: PayrollRowCalculated, idx: number) => string | number;
    getTotal: () => string | number;
  }[] = [
    {
      key: 'sl',
      header: isEn ? 'SL' : 'ক্র/নং',
      getValue: (_row, idx) => serialNumbers?.[idx] ?? idx + 1,
      getTotal: () => '',
    },
    {
      key: 'cardNo',
      header: isEn ? 'Card No.' : 'কার্ড নং',
      getValue: (row) => row.cardNo,
      getTotal: () => '',
    },
    {
      key: 'designation',
      header: isEn ? 'Designation' : 'পদবী',
      getValue: (row) => getDesignationLabel(row.designation, lang),
      getTotal: () => '',
    },
    {
      key: 'name',
      header: isEn ? 'Name' : 'নাম',
      getValue: (row) => getLocalizedSampleText(row.name, lang),
      getTotal: () => (isEn ? 'Grand Total' : 'সর্বমোট'),
    },
    {
      key: 'basicSalary',
      header: isEn ? 'Basic Salary' : 'মূল বেতন',
      getValue: (row) => csvNum(row.basicSalary),
      getTotal: () => csvNum(totals.basicSalary),
    },
    {
      key: 'overtime',
      header: isEn ? 'Overtime' : 'ওভারটাইম',
      getValue: (row) => csvNum(row.overtime),
      getTotal: () => csvNum(totals.overtime),
    },
    {
      key: 'replacementDuty',
      header: isEn ? 'Rep. (+)' : 'বদলি (+)',
      getValue: (row) => csvNum(row.replacementDuty),
      getTotal: () => csvNum(totals.replacementDuty),
    },
    {
      key: 'replacementDeduction',
      header: isEn ? 'Rep. (-)' : 'বদলি (-)',
      getValue: (row) => csvNum(row.replacementDeduction),
      getTotal: () => csvNum(totals.replacementDeduction),
    },
    {
      key: 'bonus',
      header: isEn ? 'Bonus' : 'বোনাস',
      getValue: (row) => csvNum(row.bonus),
      getTotal: () => csvNum(totals.bonus),
    },
    {
      key: 'allowance',
      header: displaySettings.col7Label,
      getValue: (row) => csvNum(row.allowance),
      getTotal: () => csvNum(totals.allowance),
    },
    {
      key: 'otherDeduction',
      header: isEn ? 'Deduction' : 'কর্তন',
      getValue: (row) => csvNum(row.otherDeduction),
      getTotal: () => csvNum(totals.otherDeduction),
    },
    {
      key: 'netSalary',
      header: isEn ? 'Net Salary' : 'মোট বেতন',
      getValue: (row) => csvNum(row.netSalary),
      getTotal: () => totals.netSalary,
    },
    {
      key: 'signature',
      header: isEn ? 'Signature' : 'স্বাক্ষর',
      getValue: (row) => row.signatureText || '',
      getTotal: () => '',
    },
    {
      key: 'remarks',
      header: isEn ? 'Remarks' : 'মন্তব্য',
      getValue: (row) => getLocalizedSampleText(row.remarks, lang),
      getTotal: () => '',
    },
  ];

  const activeColumns = allCsvColumns.filter(
    (col) => visibleColumns?.[col.key] !== false
  );
  const headers = activeColumns.map((col) => col.header);

  const escapeCsv = (val: string | number): string => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const csvRows = rows.map((row, idx) =>
    activeColumns.map((col) => escapeCsv(col.getValue(row, idx))).join(',')
  );

  csvRows.push(
    activeColumns.map((col) => escapeCsv(col.getTotal())).join(',')
  );

  const bom = '\uFEFF';
  const csvContent =
    bom + [headers.map(escapeCsv).join(','), ...csvRows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
  const exportName = fileSlug || monthKey;
  triggerSafeDownload(blob, `security-payroll-${exportName}.csv`);
}

interface PdfColumn {
  key: PdfColumnKey;
  label: string;
  width: number;
  align: 'left' | 'center' | 'right';
  highlight?: boolean;
  section: 'prefix' | 'amount' | 'tail';
  getValue: (row: PayrollRowCalculated, idx: number) => string;
  getTotal: () => string;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const clean = String(text ?? '').trim();
  if (!clean) return [''];
  if (ctx.measureText(clean).width <= maxWidth) return [clean];

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = '';
      }
      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        let chunk = '';
        for (const ch of Array.from(word)) {
          if (ctx.measureText(chunk + ch).width <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      }
    }
  }

  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

function drawAlignedLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  w: number,
  h: number,
  align: 'left' | 'center' | 'right',
  lineHeight: number,
  padX: number
) {
  const totalTextHeight = lines.length * lineHeight;
  const startY = y + (h - totalTextHeight) / 2 + lineHeight * 0.78;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = align;

  const textX =
    align === 'center'
      ? x + w / 2
      : align === 'right'
      ? x + w - padX
      : x + padX;

  lines.forEach((line, i) => {
    ctx.fillText(line, textX, startY + i * lineHeight);
  });
}

/**
 * Generates an A4 Landscape PDF directly via Canvas 2D + jsPDF in <100ms,
 * bypassing slow SVG foreignObject DOM serialization and broken print web-fonts.
 */
export function exportPayrollPdfFast({
  rows,
  totals,
  displaySettings,
  monthKey,
  roleFilter,
  activeSignatures,
  lang,
  periodTitle,
  fileSlug,
  serialNumbers,
  visibleColumns,
}: PdfExportParams): void {
  const isEn = lang === 'en';

  // A4 Landscape printable region: 281mm x 194mm (with 8mm PDF margin)
  // 8 px per mm => 2248 x 1552 px
  const PAGE_W = 2248;
  const PAGE_H = 1552;
  const MARGIN_MM = 8;
  const PDF_IMG_W_MM = 297 - MARGIN_MM * 2; // 281mm
  const PDF_IMG_H_MM = 210 - MARGIN_MM * 2; // 194mm

  const allColumns: PdfColumn[] = [
    {
      key: 'sl',
      label: isEn ? 'SL' : 'ক্র/নং',
      width: 92,
      align: 'center',
      section: 'prefix',
      getValue: (_row, idx) =>
        formatSerialNumber(serialNumbers?.[idx] ?? idx + 1, lang),
      getTotal: () => '',
    },
    {
      key: 'cardNo',
      label: isEn ? 'Card No.' : 'কার্ড নং',
      width: 120,
      align: 'center',
      section: 'prefix',
      getValue: (row) => localizeDigits(row.cardNo, lang),
      getTotal: () => '',
    },
    {
      key: 'designation',
      label: isEn ? 'Designation' : 'পদবী',
      width: 194,
      align: 'left',
      section: 'prefix',
      getValue: (row) => getDesignationLabel(row.designation, lang),
      getTotal: () => '',
    },
    {
      key: 'name',
      label: isEn ? 'Name' : 'নাম',
      width: 314,
      align: 'left',
      section: 'prefix',
      getValue: (row) => getLocalizedSampleText(row.name, lang),
      getTotal: () => '',
    },
    {
      key: 'basicSalary',
      label: isEn ? 'Basic Salary' : 'মূল বেতন',
      width: 146,
      align: 'right',
      section: 'amount',
      getValue: (row) => formatAmountOrEmpty(row.basicSalary, lang),
      getTotal: () => formatAmountOrEmpty(totals.basicSalary, lang),
    },
    {
      key: 'overtime',
      label: isEn ? 'Overtime' : 'ওভারটাইম',
      width: 132,
      align: 'right',
      section: 'amount',
      getValue: (row) => formatAmountOrEmpty(row.overtime, lang),
      getTotal: () => formatAmountOrEmpty(totals.overtime, lang),
    },
    {
      key: 'replacementDuty',
      label: isEn ? 'Rep. (+)' : 'বদলি (+)',
      width: 130,
      align: 'right',
      section: 'amount',
      getValue: (row) => formatAmountOrEmpty(row.replacementDuty, lang),
      getTotal: () => formatAmountOrEmpty(totals.replacementDuty, lang),
    },
    {
      key: 'replacementDeduction',
      label: isEn ? 'Rep. (-)' : 'বদলি (-)',
      width: 130,
      align: 'right',
      section: 'amount',
      getValue: (row) => formatAmountOrEmpty(row.replacementDeduction, lang),
      getTotal: () => formatAmountOrEmpty(totals.replacementDeduction, lang),
    },
    {
      key: 'bonus',
      label: isEn ? 'Bonus' : 'বোনাস',
      width: 118,
      align: 'right',
      section: 'amount',
      getValue: (row) => formatAmountOrEmpty(row.bonus, lang),
      getTotal: () => formatAmountOrEmpty(totals.bonus, lang),
    },
    {
      key: 'allowance',
      label: displaySettings.col7Label,
      width: 124,
      align: 'right',
      section: 'amount',
      getValue: (row) => formatAmountOrEmpty(row.allowance, lang),
      getTotal: () => formatAmountOrEmpty(totals.allowance, lang),
    },
    {
      key: 'otherDeduction',
      label: isEn ? 'Deduction' : 'কর্তন',
      width: 120,
      align: 'right',
      section: 'amount',
      getValue: (row) => formatAmountOrEmpty(row.otherDeduction, lang),
      getTotal: () => formatAmountOrEmpty(totals.otherDeduction, lang),
    },
    {
      key: 'netSalary',
      label: isEn ? 'Net Salary' : 'মোট বেতন',
      width: 158,
      align: 'right',
      highlight: true,
      section: 'amount',
      getValue: (row) => formatAmountOrEmpty(row.netSalary, lang),
      getTotal: () => `৳ ${formatAmount(totals.netSalary, lang)}`,
    },
    {
      key: 'signature',
      label: isEn ? 'Signature' : 'স্বাক্ষর',
      width: 170,
      align: 'center',
      section: 'tail',
      getValue: (row) => row.signatureText || '',
      getTotal: () => '',
    },
    {
      key: 'remarks',
      label: isEn ? 'Remarks' : 'মন্তব্য',
      width: 300,
      align: 'left',
      section: 'tail',
      getValue: (row) => getLocalizedSampleText(row.remarks, lang),
      getTotal: () => '',
    },
  ];

  const filteredColumns = allColumns.filter(
    (col) => visibleColumns?.[col.key] !== false
  );
  const rawTotalWidth = filteredColumns.reduce((sum, c) => sum + c.width, 0);
  const widthScale = rawTotalWidth > 0 ? PAGE_W / rawTotalWidth : 1;
  const columns: PdfColumn[] = filteredColumns.map((col) => ({
    ...col,
    width: Math.floor(col.width * widthScale),
  }));
  if (columns.length > 0) {
    const usedW = columns.reduce((sum, c) => sum + c.width, 0);
    columns[columns.length - 1].width += PAGE_W - usedW;
  }

  const pages: HTMLCanvasElement[] = [];

  const createPageCanvas = (): {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
  } => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context for PDF export');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    pages.push(canvas);
    return { canvas, ctx };
  };

  const drawLetterhead = (
    ctx: CanvasRenderingContext2D,
    isFirstPage: boolean
  ): number => {
    let y = 10;

    // Company Name
    ctx.fillStyle = '#020617';
    ctx.font = `700 ${isFirstPage ? 38 : 28}px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(displaySettings.companyName, PAGE_W / 2, y);
    y += isFirstPage ? 48 : 36;

    if (isFirstPage) {
      // Address & Phone
      ctx.fillStyle = '#334155';
      ctx.font = `400 21px ${FONT_STACK}`;
      const contactLine = `${displaySettings.companyAddress} · ${
        isEn ? 'Phone:' : 'ফোন:'
      } ${localizeDigits(displaySettings.companyPhone, lang)}`;
      ctx.fillText(contactLine, PAGE_W / 2, y);
      y += 38;
    }

    // Sheet Title + Period box
    const titleText =
      periodTitle ||
      `${displaySettings.sheetTitle} — ${formatMonthYearByLang(
        monthKey,
        lang
      )}`;
    ctx.font = `700 25px ${FONT_STACK}`;
    const titleBoxW = Math.min(
      PAGE_W - 120,
      Math.max(520, ctx.measureText(titleText).width + 96)
    );
    const titleBoxX = (PAGE_W - titleBoxW) / 2;
    const titleBoxH = 44;

    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(titleBoxX, y);
    ctx.lineTo(titleBoxX + titleBoxW, y);
    ctx.moveTo(titleBoxX, y + titleBoxH);
    ctx.lineTo(titleBoxX + titleBoxW, y + titleBoxH);
    ctx.stroke();

    ctx.fillStyle = '#020617';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(titleText, PAGE_W / 2, y + titleBoxH / 2 + 1);
    y += titleBoxH + 14;

    // Meta line
    ctx.font = `400 20px ${FONT_STACK}`;
    ctx.fillStyle = '#334155';
    ctx.textBaseline = 'top';

    const orderText = `${isEn ? 'Order:' : 'বিন্যাস:'} ${
      isEn ? 'By Card No. Seniority' : 'কার্ড নং সিনিয়রিটি অনুযায়ী'
    }${roleFilter !== 'all' ? ` (${getDesignationLabel(roleFilter, lang)})` : ''}`;
    ctx.textAlign = 'left';
    ctx.fillText(orderText, 0, y);

    const summaryText = `${isEn ? 'Total Staff:' : 'মোট সদস্য:'} ${localizeDigits(
      rows.length,
      lang
    )} ${isEn ? '' : 'জন '}· ${isEn ? 'Total Payable:' : 'সর্বমোট প্রদেয়:'} ৳ ${formatAmount(
      totals.netSalary,
      lang
    )}`;
    ctx.textAlign = 'right';
    ctx.fillText(summaryText, PAGE_W, y);
    y += 30;

    // Thick divider
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(PAGE_W, y);
    ctx.stroke();

    return y + 18;
  };

  const drawTableHeader = (
    ctx: CanvasRenderingContext2D,
    startY: number
  ): number => {
    const baseFontSize = 20;
    const lineHeight = 25;
    const padX = 10;
    const headerH = 56;

    let x = 0;
    columns.forEach((col) => {
      ctx.fillStyle = col.highlight ? '#e2e8f0' : '#f1f5f9';
      ctx.fillRect(x, startY, col.width, headerH);

      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x, startY, col.width, headerH);

      let fontSize = baseFontSize;
      const maxTextW = Math.max(20, col.width - padX * 2);
      ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
      while (fontSize > 13 && ctx.measureText(col.label).width > maxTextW) {
        fontSize -= 1;
        ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
      }

      ctx.fillStyle = '#020617';
      drawAlignedLines(
        ctx,
        [col.label],
        x,
        startY,
        col.width,
        headerH,
        col.align,
        lineHeight,
        padX
      );
      x += col.width;
    });

    return startY + headerH;
  };

  let { ctx } = createPageCanvas();
  let curY = drawLetterhead(ctx, true);
  curY = drawTableHeader(ctx, curY);

  const rowLineHeight = 24;
  const padX = 10;

  if (rows.length === 0) {
    const emptyH = 90;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(0, curY, PAGE_W, emptyH);
    ctx.fillStyle = '#64748b';
    ctx.font = `400 22px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      isEn
        ? 'No members found to display.'
        : 'প্রকাশ করার মতো কোনো সদস্য পাওয়া যায়নি।',
      PAGE_W / 2,
      curY + emptyH / 2
    );
    curY += emptyH;
  } else {
    rows.forEach((row, idx) => {
      const cellTexts = columns.map((col) => col.getValue(row, idx));

      ctx.font = `400 20px ${FONT_STACK}`;
      const wrappedCells = cellTexts.map((txt, colIdx) => {
        const key = columns[colIdx].key;
        if (key === 'cardNo' || key === 'netSalary') {
          ctx.font = `700 20px ${FONT_STACK}`;
        } else {
          ctx.font = `400 20px ${FONT_STACK}`;
        }
        return wrapTextLines(ctx, txt, columns[colIdx].width - padX * 2);
      });

      const maxLines = Math.max(1, ...wrappedCells.map((l) => l.length));
      const rowH = Math.max(52, maxLines * rowLineHeight + 18);

      if (curY + rowH > PAGE_H - 18) {
        ({ ctx } = createPageCanvas());
        curY = drawLetterhead(ctx, false);
        curY = drawTableHeader(ctx, curY);
      }

      let x = 0;
      columns.forEach((col, colIdx) => {
        const isEven = idx % 2 === 1;
        ctx.fillStyle = col.highlight
          ? '#f1f5f9'
          : isEven
          ? '#f8fafc'
          : '#ffffff';
        ctx.fillRect(x, curY, col.width, rowH);

        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(x, curY, col.width, rowH);

        if (
          col.key === 'sl' ||
          col.key === 'cardNo' ||
          col.key === 'netSalary'
        ) {
          ctx.font = `700 20px ${FONT_STACK}`;
          ctx.fillStyle = '#020617';
        } else if (col.key === 'name') {
          ctx.font = `500 20px ${FONT_STACK}`;
          ctx.fillStyle = '#020617';
        } else if (col.key === 'signature') {
          ctx.font = `400 18px ${FONT_STACK}`;
          ctx.fillStyle = '#475569';
        } else {
          ctx.font = `400 20px ${FONT_STACK}`;
          ctx.fillStyle = '#0f172a';
        }

        drawAlignedLines(
          ctx,
          wrappedCells[colIdx],
          x,
          curY,
          col.width,
          rowH,
          col.align,
          rowLineHeight,
          padX
        );
        x += col.width;
      });

      curY += rowH;
    });
  }

  // Grand Total row
  const totalH = 58;
  if (curY + totalH > PAGE_H - 18) {
    ({ ctx } = createPageCanvas());
    curY = drawLetterhead(ctx, false);
    curY = drawTableHeader(ctx, curY);
  }

  const labelSpanW = columns
    .filter((col) => col.section === 'prefix')
    .reduce((sum, col) => sum + col.width, 0);

  if (labelSpanW > 0) {
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, curY, labelSpanW, totalH);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(0, curY, labelSpanW, totalH);

    ctx.fillStyle = '#020617';
    ctx.font = `700 21px ${FONT_STACK}`;
    const grandTotalLabel = isEn
      ? `Grand Total (${rows.length} Staff) :`
      : `সর্বমোট (${localizeDigits(rows.length, lang)} জন) :`;
    drawAlignedLines(
      ctx,
      [grandTotalLabel],
      0,
      curY,
      labelSpanW,
      totalH,
      'right',
      24,
      14
    );
  }

  let tx = labelSpanW;
  columns
    .filter((col) => col.section === 'amount')
    .forEach((col) => {
      ctx.fillStyle = col.highlight ? '#e2e8f0' : '#f1f5f9';
      ctx.fillRect(tx, curY, col.width, totalH);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(tx, curY, col.width, totalH);

      ctx.fillStyle = '#020617';
      ctx.font = `700 ${col.highlight ? 22 : 20}px ${FONT_STACK}`;
      drawAlignedLines(
        ctx,
        [col.getTotal()],
        tx,
        curY,
        col.width,
        totalH,
        'right',
        24,
        padX
      );
      tx += col.width;
    });

  const tailSpanW = columns
    .filter((col) => col.section === 'tail')
    .reduce((sum, col) => sum + col.width, 0);
  if (tailSpanW > 0) {
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(tx, curY, tailSpanW, totalH);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(tx, curY, tailSpanW, totalH);
  }
  curY += totalH;

  // Signature Footer
  if (activeSignatures.length > 0) {
    const sigBlockNeeded = 155;
    if (curY + sigBlockNeeded > PAGE_H - 12) {
      ({ ctx } = createPageCanvas());
      curY = drawLetterhead(ctx, false) + 20;
    } else {
      curY += 96;
    }

    const sigCount = activeSignatures.length;
    const gap = 80;
    const slotW = (PAGE_W - gap * (sigCount - 1)) / sigCount;

    activeSignatures.forEach((sig, idx) => {
      const sx = idx * (slotW + gap);
      const lineMargin = Math.min(48, slotW * 0.14);

      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx + lineMargin, curY);
      ctx.lineTo(sx + slotW - lineMargin, curY);
      ctx.stroke();

      ctx.fillStyle = '#1e293b';
      ctx.font = `600 22px ${FONT_STACK}`;
      const wrappedSig = wrapTextLines(ctx, sig.label, slotW - 12);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      wrappedSig.forEach((line, lIdx) => {
        ctx.fillText(line, sx + slotW / 2, curY + 12 + lIdx * 26);
      });
    });
  }

  // Assemble PDF and trigger safe download
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  pages.forEach((pageCanvas, pageIndex) => {
    if (pageIndex > 0) pdf.addPage();
    const imgData = pageCanvas.toDataURL('image/jpeg', 0.94);
    pdf.addImage(
      imgData,
      'JPEG',
      MARGIN_MM,
      MARGIN_MM,
      PDF_IMG_W_MM,
      PDF_IMG_H_MM,
      undefined,
      'FAST'
    );
  });

  const pdfBlob = pdf.output('blob');
  const exportName = fileSlug || monthKey;
  triggerSafeDownload(pdfBlob, `security-payroll-${exportName}.pdf`);
}
