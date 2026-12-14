export type ExportFormat = 'xlsx' | 'csv' | 'txt';

export interface TabularReadResult {
  rows: unknown[][];
  error: string | null;
}

function decodeTextBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 2) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      return new TextDecoder('utf-16le').decode(bytes);
    }
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      return new TextDecoder('utf-16be').decode(bytes);
    }
  }
  return new TextDecoder('utf-8').decode(bytes);
}

async function readTextFile(file: File): Promise<string> {
  if (typeof file.arrayBuffer === 'function') {
    return decodeTextBuffer(await file.arrayBuffer());
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(decodeTextBuffer(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file.'));
    reader.readAsArrayBuffer(file);
  });
}

function detectDelimiter(firstLine: string): string {
  const candidates = [',', ';', '\t'];
  let best = ',';
  let bestCount = -1;
  for (const candidate of candidates) {
    const count = firstLine.split(candidate).length - 1;
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best;
}

function parseDelimitedRows(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = detectDelimiter(firstLine);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i];
    if (inQuotes) {
      if (char === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char === '\r') {
      if (clean[i + 1] !== '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      }
    } else {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => String(cell).trim() !== ''));
}

export interface TabularSheet {
  name: string;
  rows: unknown[][];
}

export interface TabularSheetsResult {
  sheets: TabularSheet[];
  error: string | null;
}

function isDelimitedFile(file: File): boolean {
  const type = (file.type || '').toLowerCase();
  return (
    /\.(csv|txt|tsv)$/i.test(file.name) ||
    (!/\.(xlsx|xls)$/i.test(file.name) &&
      (type === 'text/csv' ||
        type === 'application/csv' ||
        type === 'text/plain' ||
        type === 'text/tab-separated-values' ||
        type === 'text/tsv' ||
        type === 'text/comma-separated-values' ||
        type === 'application/vnd.ms-excel'))
  );
}

function expandCollapsedRows(rows: unknown[][]): unknown[][] {
  const nonEmpty = rows.filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''));
  if (nonEmpty.length === 0) return rows;
  const singleColumn = nonEmpty.every(
    (row) => row.filter((cell) => String(cell ?? '').trim() !== '').length <= 1
  );
  if (!singleColumn) return rows;
  const text = nonEmpty
    .map((row) => String(row.find((cell) => String(cell ?? '').trim() !== '') ?? ''))
    .join('\n');
  if (!/[,;\t]/.test(text)) return rows;
  const expanded = parseDelimitedRows(text);
  if (expanded.some((row) => row.length > 1)) return expanded;
  const delimiter = detectDelimiter(text.split(/\r?\n/, 1)[0] ?? '');
  const naive = nonEmpty.map((row) =>
    String(row.find((cell) => String(cell ?? '').trim() !== '') ?? '')
      .split(delimiter)
      .map((value) => value.trim())
  );
  return naive.some((row) => row.length > 1) ? naive : rows;
}

export async function readTabularSheets(file: File): Promise<TabularSheetsResult> {
  if (isDelimitedFile(file)) {
    try {
      const rows = parseDelimitedRows(await readTextFile(file));
      return {
        sheets: [{ name: 'Sheet1', rows: expandCollapsedRows(rows) }],
        error: null,
      };
    } catch {
      return {
        sheets: [],
        error: 'Could not read the text file. Use a plain-text CSV, TSV, or TXT file.',
      };
    }
  }

  try {
    const XLSX = await import('xlsx');
    const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    if (workbook.SheetNames.length === 0) {
      return { sheets: [], error: 'The workbook does not contain any sheets.' };
    }
    const sheets = workbook.SheetNames.map((name) => ({
      name,
      rows: expandCollapsedRows(
        XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[name], {
          header: 1,
          defval: '',
          blankrows: false,
        })
      ),
    }));
    return { sheets, error: null };
  } catch {
    return { sheets: [], error: 'Could not read the spreadsheet file.' };
  }
}

export async function readTabularRows(file: File): Promise<TabularReadResult> {
  const { sheets, error } = await readTabularSheets(file);
  if (error) {
    return { rows: [], error };
  }
  return { rows: sheets[0]?.rows ?? [], error: null };
}

export function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function saveWorkbook(
  XLSX: typeof import('xlsx'),
  workbook: import('xlsx').WorkBook,
  baseName: string,
  format: ExportFormat
): void {
  if (format === 'xlsx') {
    XLSX.writeFile(workbook, `${baseName}.xlsx`);
    return;
  }
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  const content = XLSX.utils.sheet_to_csv(firstSheet, { FS: format === 'txt' ? '\t' : ',' });
  downloadTextFile(
    `${baseName}.${format}`,
    content,
    format === 'txt' ? 'text/tab-separated-values;charset=utf-8' : 'text/csv;charset=utf-8'
  );
}
