// An in-memory stand-in for the slice of Google's Spreadsheet service that the connector script uses, for tests and for
// the ?mock=connector dev mode. It copies Sheets' habit of converting what is written: unless a range is formatted as
// plain text ('@'), numeric-looking strings become numbers, YYYY-MM-DD strings become dates, TRUE/FALSE become booleans
// and "=…" becomes a formula (shown here as the marker '#FORMULA'). Writes outside the sheet's size throw, as Google's do.

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

function convert(v) {
  if (typeof v !== 'string') return v;
  if (v.startsWith('=')) return '#FORMULA';
  if (NUMBER.test(v)) return Number(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return new Date(`${v}T00:00:00Z`);
  if (/^(true|false)$/i.test(v)) return v.toLowerCase() === 'true';
  return v;
}

function makeSheet(name, rows, maxRows) {
  const sheet = { name, rows: rows.map((r) => r.slice()), maxRows, textRegions: [] };
  const isText = (r, c) => sheet.textRegions.some((g) => r >= g.r1 && r <= g.r2 && c >= g.c1 && c <= g.c2);
  const lastRow = () => { for (let i = sheet.rows.length; i > 0; i--) if (sheet.rows[i - 1].some((v) => v !== '' && v != null)) return i; return 0; };
  const lastColumn = () => sheet.rows.reduce((m, r) => { for (let i = r.length; i > 0; i--) if (r[i - 1] !== '' && r[i - 1] != null) return Math.max(m, i); return m; }, 0);

  const range = (r, c, nr = 1, nc = 1) => ({
    getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => sheet.rows[r - 1 + i]?.[c - 1 + j] ?? '')),
    setValues(values) {
      if (r + nr - 1 > sheet.maxRows) throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
      if (values.length !== nr || values.some((row) => row.length !== nc)) throw new Error('The number of rows or columns in the data does not match the range.');
      values.forEach((row, i) => row.forEach((v, j) => {
        const rr = r - 1 + i;
        (sheet.rows[rr] ??= [])[c - 1 + j] = isText(r + i, c + j) ? v : convert(v);
      }));
      for (let i = 0; i < sheet.rows.length; i++) sheet.rows[i] ??= [];
      return range(r, c, nr, nc);
    },
    setNumberFormat(fmt) {
      if (fmt === '@') sheet.textRegions.push({ r1: r, c1: c, r2: r + nr - 1, c2: c + nc - 1 });
      return range(r, c, nr, nc);
    },
  });

  return Object.assign(sheet, {
    getLastRow: lastRow,
    getLastColumn: lastColumn,
    getMaxRows: () => sheet.maxRows,
    insertRowsAfter: (after, n) => { sheet.maxRows += n; },
    getRange: range,
    getDataRange: () => range(1, 1, Math.max(lastRow(), 1), Math.max(lastColumn(), 1)),
  });
}

/** initial: { tabName: any[][] } stored as given (so a test can plant a real Date). A new spreadsheet has only "Sheet1". */
export function fakeSpreadsheet(initial = {}, { maxRows = 1000 } = {}) {
  const sheets = new Map([['Sheet1', makeSheet('Sheet1', [], maxRows)]]);
  for (const [name, rows] of Object.entries(initial)) sheets.set(name, makeSheet(name, rows, maxRows));
  const ss = {
    getSheetByName: (n) => sheets.get(n) ?? null,
    insertSheet(n) {
      if (sheets.has(n)) throw new Error(`A sheet with the name "${n}" already exists.`);
      const s = makeSheet(n, [], maxRows);
      sheets.set(n, s);
      return s;
    },
  };
  return { ss, dump: () => Object.fromEntries([...sheets].map(([n, s]) => [n, s.rows.map((r) => r.slice())])) };
}
