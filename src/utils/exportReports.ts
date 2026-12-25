export interface CsvColumn<T> {
  header: string;
  value: (row: T) => string | number | boolean | null | undefined;
}

const escapeCsvCell = (raw: string | number | boolean | null | undefined): string => {
  const str = raw === null || raw === undefined ? '' : String(raw);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
};

export const escapeHtml = (raw: string | number | null | undefined): string => {
  const str = raw === null || raw === undefined ? '' : String(raw);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

const triggerBlobDownload = (blob: Blob, filename: string): void => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
};

export const downloadCsvFile = <T,>(
  filename: string,
  columns: CsvColumn<T>[],
  rows: T[],
): void => {
  const headerLine = columns.map((c) => escapeCsvCell(c.header)).join(',');
  const bodyLines = rows.map((row) =>
    columns.map((c) => escapeCsvCell(c.value(row))).join(','),
  );
  const csv = `\uFEFF${[headerLine, ...bodyLines].join('\r\n')}`;
  const safeName = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), safeName);
};

export const downloadTextFile = (filename: string, content: string): void => {
  const safeName = filename.endsWith('.txt') ? filename : `${filename}.txt`;
  triggerBlobDownload(
    new Blob([`\uFEFF${content}`], { type: 'text/plain;charset=utf-8;' }),
    safeName,
  );
};

/**
 * Opens the browser print / "Guardar como PDF" dialog using a hidden sandboxed iframe.
 * Avoids window.open() so it works safely inside embedded iframes.
 */
export const printHtmlDocument = (title: string, bodyHtml: string, styles = ''): void => {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';

  const docHtml = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #111827;
      background: #ffffff;
      font-size: 12px;
      line-height: 1.45;
    }
    h1, h2, h3, p { margin: 0; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
    th, td {
      border-bottom: 1px solid #e5e7eb;
      padding: 7px 8px;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: #f4f7f4;
      color: #124e3f;
      font-weight: 700;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .right { text-align: right; }
    .muted { color: #6b7280; }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #124e3f;
      padding-bottom: 10px;
      margin-bottom: 14px;
    }
    .brand { font-size: 18px; font-weight: 800; color: #124e3f; }
    .summary {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
      gap: 8px;
      margin-bottom: 14px;
    }
    .kpi {
      border: 1px solid #e5e7eb;
      border-radius: 8px;
      padding: 8px 10px;
      background: #f9fafb;
    }
    .kpi-label { font-size: 10px; text-transform: uppercase; color: #6b7280; font-weight: 600; }
    .kpi-val { font-size: 15px; font-weight: 800; color: #111827; margin-top: 2px; }
    .footer {
      margin-top: 18px;
      padding-top: 8px;
      border-top: 1px dashed #d1d5db;
      font-size: 10px;
      color: #6b7280;
      display: flex;
      justify-content: space-between;
    }
    @media print {
      body { padding: 8px; }
      @page { margin: 12mm; }
    }
    ${styles}
  </style>
</head>
<body>${bodyHtml}</body>
</html>`;

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1500);
  };

  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      // Best-effort print invocation in sandboxed environments.
    } finally {
      cleanup();
    }
  };

  iframe.srcdoc = docHtml;
  document.body.appendChild(iframe);
};

export interface ReportKpi {
  label: string;
  value: string;
}

export const printTableReport = <T,>(options: {
  title: string;
  subtitle?: string;
  kpis?: ReportKpi[];
  columns: Array<CsvColumn<T> & { align?: 'left' | 'right' }>;
  rows: T[];
  footerNote?: string;
}): void => {
  const { title, subtitle, kpis = [], columns, rows, footerNote } = options;
  const generatedAt = new Date().toLocaleString('es-GT', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const kpiHtml = kpis.length
    ? `<div class="summary">${kpis
        .map(
          (k) =>
            `<div class="kpi"><div class="kpi-label">${escapeHtml(k.label)}</div><div class="kpi-val">${escapeHtml(k.value)}</div></div>`,
        )
        .join('')}</div>`
    : '';

  const thead = `<tr>${columns
    .map(
      (c) =>
        `<th class="${c.align === 'right' ? 'right' : ''}">${escapeHtml(c.header)}</th>`,
    )
    .join('')}</tr>`;

  const tbody = rows.length
    ? rows
        .map(
          (row) =>
            `<tr>${columns
              .map(
                (c) =>
                  `<td class="${c.align === 'right' ? 'right' : ''}">${escapeHtml(
                    c.value(row) === null || c.value(row) === undefined
                      ? ''
                      : String(c.value(row)),
                  )}</td>`,
              )
              .join('')}</tr>`,
        )
        .join('')
    : `<tr><td colspan="${columns.length}" class="muted" style="text-align:center;padding:18px;">Sin registros para mostrar</td></tr>`;

  const bodyHtml = `
    <div class="header">
      <div>
        <div class="brand">KioskoGT</div>
        <h2 style="margin-top:4px;font-size:16px;">${escapeHtml(title)}</h2>
        ${subtitle ? `<p class="muted" style="margin-top:2px;">${escapeHtml(subtitle)}</p>` : ''}
      </div>
      <div class="right muted" style="font-size:11px;">
        <div>Generado: ${escapeHtml(generatedAt)}</div>
        <div>Registros: ${rows.length}</div>
      </div>
    </div>
    ${kpiHtml}
    <table><thead>${thead}</thead><tbody>${tbody}</tbody></table>
    <div class="footer">
      <span>${escapeHtml(footerNote || 'Documento generado desde KioskoGT')}</span>
      <span>${escapeHtml(title)}</span>
    </div>
  `;

  printHtmlDocument(title, bodyHtml);
};
