/**
 * excel.js
 * A tiny .xlsx writer — real Excel workbooks, no dependency.
 *
 * The CSV exports elsewhere in the app (admin Transactions, expert Earnings)
 * are one flat table each, which CSV handles fine. The affiliate screen is
 * three different tables of the same account, and flattening them into one
 * CSV — or making the user click three separate downloads — is worse than
 * handing over one workbook with a sheet per table.
 *
 * An .xlsx is a ZIP of XML parts, so the whole thing is: build the XML, store
 * it (no compression — Excel accepts stored entries and it saves ~150 lines of
 * DEFLATE), write the ZIP structures by hand. Everything here is spec-minimal:
 * the parts Excel refuses to open without, and nothing else.
 *
 * Sheet shape:
 *   { name, columns: [{ header, width }], rows: [[cell, cell, …]] }
 *
 * A cell is a string, a number, null/undefined (blank), or
 * { v, bold } for a value that needs the header's bold style. Numbers land as
 * NUMERIC cells so totals in Excel actually add up — the one thing CSV gets
 * right by accident and a naive text-only writer gets wrong.
 */

// ── XML ───────────────────────────────────────────────────────────────────────

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Control characters are illegal in XML 1.0 and Excel rejects the whole
    // file over one of them — strip rather than risk an unopenable workbook.
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
}

/** 1 → A, 27 → AA. */
function colName(index) {
  let n = index;
  let name = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

// Excel truncates sheet names at 31 chars and rejects []:*?/\ outright.
function safeSheetName(name, index) {
  const cleaned = String(name || `Sheet${index + 1}`).replace(/[[\]:*?/\\]/g, ' ').trim();
  return (cleaned || `Sheet${index + 1}`).slice(0, 31);
}

function cellXml(ref, value, bold) {
  const style = bold ? ' s="1"' : '';
  if (value === null || value === undefined || value === '') return `<c r="${ref}"${style}/>`;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${ref}"${style}><v>${value}</v></c>`;
  }
  // inlineStr rather than a shared-strings table: one fewer part to keep
  // consistent, and these exports are small enough that dedup buys nothing.
  return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
}

function rowXml(cells, rowNumber) {
  const body = cells
    .map((cell, i) => {
      const isObj = cell && typeof cell === 'object' && !Array.isArray(cell);
      const value = isObj ? cell.v : cell;
      const bold = isObj ? !!cell.bold : false;
      return cellXml(`${colName(i + 1)}${rowNumber}`, value, bold);
    })
    .join('');
  return `<row r="${rowNumber}">${body}</row>`;
}

function sheetXml(sheet) {
  const columns = sheet.columns || [];
  const cols = columns.length
    ? `<cols>${columns
        .map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width || 18}" customWidth="1"/>`)
        .join('')}</cols>`
    : '';

  const rows = [];
  let r = 1;
  if (columns.length) {
    rows.push(rowXml(columns.map((c) => ({ v: c.header, bold: true })), r++));
  }
  for (const row of sheet.rows || []) rows.push(rowXml(row, r++));

  return `${XML_HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${rows.join('')}</sheetData></worksheet>`;
}

// Fonts, fills and borders all have to be present with their default entries in
// the exact order below — Excel repairs (or refuses) a styleSheet that skips
// them, even though nothing references them. Only style s="1" (bold) is used.
const STYLES_XML = `${XML_HEAD}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

// ── ZIP (stored, no compression) ──────────────────────────────────────────────

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const encoder = new TextEncoder();

/**
 * @param {Array<{name: string, data: string}>} files
 * @returns {Uint8Array} the ZIP archive
 */
function zip(files) {
  const entries = files.map((f) => {
    const nameBytes = encoder.encode(f.name);
    const dataBytes = encoder.encode(f.data);
    return { nameBytes, dataBytes, crc: crc32(dataBytes), offset: 0 };
  });

  const LOCAL_HEADER = 30;
  const CENTRAL_HEADER = 46;
  const EOCD = 22;

  let total = EOCD;
  for (const e of entries) {
    total += LOCAL_HEADER + e.nameBytes.length + e.dataBytes.length;
    total += CENTRAL_HEADER + e.nameBytes.length;
  }

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let pos = 0;
  const u16 = (v) => { view.setUint16(pos, v, true); pos += 2; };
  const u32 = (v) => { view.setUint32(pos, v >>> 0, true); pos += 4; };
  const bytes = (b) => { out.set(b, pos); pos += b.length; };

  // A fixed DOS timestamp (1 Jan 1980) rather than "now": nothing reads it, and
  // a constant keeps two exports of the same data byte-identical.
  const DOS_TIME = 0;
  const DOS_DATE = 33; // (1980-1980)<<9 | 1<<5 | 1

  for (const e of entries) {
    e.offset = pos;
    u32(0x04034b50);
    u16(20);          // version needed
    u16(0x0800);      // UTF-8 filenames
    u16(0);           // method: stored
    u16(DOS_TIME); u16(DOS_DATE);
    u32(e.crc);
    u32(e.dataBytes.length); // compressed size == uncompressed, stored
    u32(e.dataBytes.length);
    u16(e.nameBytes.length);
    u16(0);           // extra field length
    bytes(e.nameBytes);
    bytes(e.dataBytes);
  }

  const centralStart = pos;
  for (const e of entries) {
    u32(0x02014b50);
    u16(20);          // version made by
    u16(20);          // version needed
    u16(0x0800);
    u16(0);
    u16(DOS_TIME); u16(DOS_DATE);
    u32(e.crc);
    u32(e.dataBytes.length);
    u32(e.dataBytes.length);
    u16(e.nameBytes.length);
    u16(0);           // extra
    u16(0);           // comment
    u16(0);           // disk number
    u16(0);           // internal attrs
    u32(0);           // external attrs
    u32(e.offset);
    bytes(e.nameBytes);
  }

  // Captured before the EOCD is written — `pos` has moved on by the time the
  // size field itself is emitted, and using it there under-reports by 12 bytes.
  const centralSize = pos - centralStart;

  u32(0x06054b50);
  u16(0); u16(0);
  u16(entries.length); u16(entries.length);
  u32(centralSize);
  u32(centralStart);
  u16(0);             // comment length

  return out;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Build a workbook. Returns the raw bytes so this stays testable outside a
 * browser — the DOM only shows up in downloadWorkbook below.
 */
export function buildWorkbook(sheets) {
  const list = (sheets || []).filter(Boolean);
  if (list.length === 0) throw new Error('A workbook needs at least one sheet.');

  const names = list.map((s, i) => safeSheetName(s.name, i));

  const files = [
    {
      name: '[Content_Types].xml',
      data:
        `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        list
          .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
          .join('') +
        '</Types>',
    },
    {
      name: '_rels/.rels',
      data:
        `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    },
    {
      name: 'xl/workbook.xml',
      data:
        `${XML_HEAD}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>` +
        names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
        '</sheets></workbook>',
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data:
        `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        list
          .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
          .join('') +
        // Styles takes the id after the last sheet so the numbering never collides.
        `<Relationship Id="rId${list.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        '</Relationships>',
    },
    { name: 'xl/styles.xml', data: STYLES_XML },
    ...list.map((sheet, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(sheet) })),
  ];

  return zip(files);
}

/** Build and hand to the browser as a download. */
export function downloadWorkbook(sheets, filename) {
  const bytes = buildWorkbook(sheets);
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoked on the next tick — Safari cancels the download if the URL dies
  // while the click is still being handled.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** `2026-08-05` — for filenames. */
export function todayStamp() {
  return new Date().toISOString().split('T')[0];
}
