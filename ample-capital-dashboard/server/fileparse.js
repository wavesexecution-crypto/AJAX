// Upload parsing for the Import Centre: CSV, JSON, and XLSX (minimal reader).
// Server-side only (uses node:zlib for XLSX deflate entries). Pure functions
// over Buffers — unit-tested in test/fileparse.test.js. XLSX support covers
// the first worksheet, shared/inline strings, numbers and booleans; formulas
// return their cached values; dates arrive as Excel serial numbers (the
// import mapping/validation layer reports this rather than guessing).
import { inflateRawSync } from 'node:zlib';

const MAX_ROWS = 10000;
const MAX_COLS = 100;
const MAX_BYTES = 50 * 1024 * 1024;

export class ParseError extends Error {}

const cleanCell = (v) => (v === null || v === undefined ? '' : String(v));

// --- CSV --------------------------------------------------------------------
// RFC-4180-ish parser: quoted fields, escaped quotes, embedded newlines,
// CRLF/LF, delimiter auto-detection (comma / semicolon / tab).
export function parseCsv(text) {
  if (typeof text !== 'string') throw new ParseError('CSV content must be text.');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // BOM
  const firstLine = text.split(/\r\n|\n/)[0] || '';
  const candidates = [',', ';', '\t'];
  const delim = candidates.reduce((best, d) => {
    const count = firstLine.split(d).length - 1;
    return count > (best.count || 0) ? { d, count } : best;
  }, { d: ',', count: 0 }).d;

  const rows = [];
  let row = [], field = '', inQuotes = false;
  const pushField = () => { row.push(field); field = ''; };
  const pushRow = () => { pushField(); rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      pushField();
    } else if (ch === '\n') {
      pushRow();
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      pushRow();
    } else {
      field += ch;
    }
  }
  if (inQuotes) throw new ParseError('Unterminated quoted field in CSV.');
  if (field.length || row.length) pushRow();
  const trimmed = rows.filter((r) => r.some((c) => String(c).trim() !== ''));
  if (!trimmed.length) throw new ParseError('CSV contains no rows.');
  return finalize(trimmed.map((r) => r.map(cleanCell)));
}

// --- JSON -------------------------------------------------------------------
export function parseJson(text) {
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new ParseError(`Invalid JSON: ${e.message}`); }
  let arr = null;
  if (Array.isArray(data)) arr = data;
  else if (data && Array.isArray(data.data)) arr = data.data;
  else if (data && Array.isArray(data.rows) && Array.isArray(data.headers)) {
    return finalize([data.headers, ...data.rows].map((r) => r.map(cleanCell)));
  }
  if (!arr) throw new ParseError('JSON must be an array of objects (or {data:[…]} / {headers,rows}).');
  if (!arr.length || typeof arr[0] !== 'object' || arr[0] === null) {
    throw new ParseError('JSON array must contain objects.');
  }
  const headers = [];
  for (const obj of arr) for (const k of Object.keys(obj)) if (!headers.includes(k)) headers.push(k);
  const rows = arr.map((obj) => headers.map((h) => {
    const v = obj[h];
    return v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : cleanCell(v);
  }));
  return finalize([headers, ...rows]);
}

// --- XLSX (minimal zip + sheet XML reader) ----------------------------------
function unzipEntries(buffer) {
  // Locate End of Central Directory record.
  let eocd = -1;
  const min = Math.max(0, buffer.length - 66000);
  for (let i = buffer.length - 22; i >= min; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ParseError('XLSX: ZIP end-of-central-directory not found.');
  const entryCount = buffer.readUInt16LE(eocd + 10);
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  const entries = new Map();
  let p = cdOffset;
  for (let n = 0; n < entryCount; n++) {
    if (buffer.readUInt32LE(p) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(p + 10);
    const compSize = buffer.readUInt32LE(p + 20);
    const nameLen = buffer.readUInt16LE(p + 28);
    const extraLen = buffer.readUInt16LE(p + 30);
    const commentLen = buffer.readUInt16LE(p + 32);
    const localOffset = buffer.readUInt32LE(p + 42);
    const name = buffer.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    // Local header: data starts after its name+extra.
    const lNameLen = buffer.readUInt16LE(localOffset + 26);
    const lExtraLen = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const comp = buffer.subarray(dataStart, dataStart + compSize);
    let content;
    if (method === 0) content = Buffer.from(comp);
    else if (method === 8) content = inflateRawSync(comp);
    else throw new ParseError(`XLSX: unsupported compression method ${method} for ${name}.`);
    if (content.length > MAX_BYTES) throw new ParseError(`XLSX entry ${name} exceeds size limit.`);
    entries.set(name, content);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

const xmlUnescape = (s) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/&amp;/g, '&');

function colIndex(ref) {
  const letters = /^[A-Z]+/.exec(ref || '')?.[0] || '';
  let idx = 0;
  for (const ch of letters) idx = idx * 26 + (ch.charCodeAt(0) - 64);
  return idx - 1;
}

export function parseXlsx(buffer) {
  const entries = unzipEntries(buffer);
  const shared = [];
  const ss = entries.get('xl/sharedStrings.xml');
  if (ss) {
    const xml = ss.toString('utf8');
    for (const m of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      shared.push(xmlUnescape([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join('')));
    }
  }
  const sheetNames = [...entries.keys()].filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort();
  if (!sheetNames.length) throw new ParseError('XLSX: no worksheet found.');
  const sheet = entries.get(sheetNames[0]).toString('utf8');
  const rows = [];
  for (const rm of sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const out = [];
    for (const cm of rm[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1];
      const inner = cm[2] || '';
      const ref = /r="([^"]+)"/.exec(attrs)?.[1] || '';
      const type = /t="([^"]+)"/.exec(attrs)?.[1] || '';
      const idx = colIndex(ref);
      if (idx < 0 || idx >= MAX_COLS) continue;
      let val = '';
      const vMatch = /<v>([\s\S]*?)<\/v>/.exec(inner);
      if (type === 's' && vMatch) val = cleanCell(shared[Number(vMatch[1])] ?? '');
      else if (type === 'inlineStr') val = xmlUnescape([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join(''));
      else if (vMatch) val = xmlUnescape(vMatch[1]);
      else if (type === 'b') val = '';
      out[idx] = val;
    }
    rows.push(out.map(cleanCell));
  }
  return finalize(rows, ['XLSX: first worksheet only; formula cells use cached values; date cells arrive as Excel serial numbers — map them to a date field only if your source uses ISO text dates, otherwise convert before import.']);
}

function finalize(rows, warnings = []) {
  const nonEmpty = rows.filter((r) => r.some((c) => String(c).trim() !== ''));
  if (!nonEmpty.length) throw new ParseError('No data rows found.');
  const headers = nonEmpty[0].map((h, i) => String(h).trim() || `Column ${i + 1}`);
  const dataRows = nonEmpty.slice(1);
  if (dataRows.length > MAX_ROWS) throw new ParseError(`Too many rows (${dataRows.length}); limit is ${MAX_ROWS}.`);
  const width = Math.max(headers.length, ...dataRows.map((r) => r.length));
  const norm = (r) => Array.from({ length: width }, (_, i) => cleanCell(r[i] ?? '').trim());
  return {
    headers: norm(headers),
    rows: dataRows.map(norm),
    warnings,
  };
}

// --- dispatch ---------------------------------------------------------------
export function parseUpload(filename, buffer) {
  if (!Buffer.isBuffer(buffer)) throw new ParseError('Upload must be binary data.');
  if (buffer.length > MAX_BYTES) throw new ParseError('File exceeds the 50 MB limit.');
  const name = String(filename || '').toLowerCase();
  if (name.endsWith('.csv')) return { format: 'csv', ...parseCsv(buffer.toString('utf8')) };
  if (name.endsWith('.json')) return { format: 'json', ...parseJson(buffer.toString('utf8')) };
  if (name.endsWith('.xlsx')) return { format: 'xlsx', ...parseXlsx(buffer) };
  // Sniff by magic when the extension is missing/unknown.
  if (buffer.length > 3 && buffer[0] === 0x50 && buffer[1] === 0x4b) return { format: 'xlsx', ...parseXlsx(buffer) };
  const head = buffer.subarray(0, 200).toString('utf8').trimStart();
  if (head.startsWith('{') || head.startsWith('[')) return { format: 'json', ...parseJson(buffer.toString('utf8')) };
  return { format: 'csv', ...parseCsv(buffer.toString('utf8')) };
}
