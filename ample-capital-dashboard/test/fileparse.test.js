import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUpload, parseCsv, ParseError } from '../server/fileparse.js';

// --- minimal stored-ZIP builder for XLSX fixtures (method 0, no compression) ---
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(buf) {
  let crc = 0xffffffff;
  for (const byte of buf) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function zipStore(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 8); // method stored
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

function sampleXlsx() {
  const shared = `<?xml version="1.0"?><sst count="6" uniqueCount="6">` +
    ['Full Name', 'Email', 'City', 'Aarav Mehta', 'aarav.mehta@example.com', 'Mumbai']
      .map((s) => `<si><t>${s}</t></si>`).join('') + `</sst>`;
  const sheet = `<?xml version="1.0"?><worksheet><sheetData>` +
    `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>` +
    `<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" t="s"><v>4</v></c><c r="C2" t="s"><v>5</v></c></row>` +
    `</sheetData></worksheet>`;
  return zipStore([
    { name: 'xl/sharedStrings.xml', data: Buffer.from(shared) },
    { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(sheet) },
  ]);
}

test('CSV parser handles quotes, embedded commas/newlines and CRLF', () => {
  const { headers, rows } = parseCsv('Name,Notes\r\n"Aarav, A.","line1\nline2"\r\n"Say ""hi""",plain\r\n');
  assert.deepEqual(headers, ['Name', 'Notes']);
  assert.equal(rows[0][0], 'Aarav, A.');
  assert.equal(rows[0][1], 'line1\nline2');
  assert.equal(rows[1][0], 'Say "hi"');
});

test('CSV parser auto-detects semicolon delimiter and strips BOM', () => {
  const { headers, rows } = parseUpload('x.csv', Buffer.from('\ufeffName;Email\nAarav;a@example.com\n', 'utf8'));
  assert.deepEqual(headers, ['Name', 'Email']);
  assert.deepEqual(rows[0], ['Aarav', 'a@example.com']);
});

test('CSV parser rejects unterminated quotes and empty input', () => {
  assert.throws(() => parseCsv('A,B\n"unterminated,x'), ParseError);
  assert.throws(() => parseCsv(''), ParseError);
});

test('JSON parser accepts arrays of objects and {headers,rows}', () => {
  const a = parseUpload('x.json', Buffer.from(JSON.stringify([{ Name: 'Aarav', Email: 'a@x.com' }, { Name: 'Meera', City: 'London' }])));
  assert.deepEqual(a.headers, ['Name', 'Email', 'City']);
  assert.equal(a.rows[1][2], 'London');
  const b = parseUpload('x.json', Buffer.from(JSON.stringify({ headers: ['A', 'B'], rows: [[1, 2]] })));
  assert.deepEqual(b.rows, [['1', '2']]);
  assert.throws(() => parseUpload('x.json', Buffer.from('{nope')), ParseError);
});

test('XLSX parser reads shared strings and cells from a stored-zip fixture', () => {
  const parsed = parseUpload('leads.xlsx', sampleXlsx());
  assert.equal(parsed.format, 'xlsx');
  assert.deepEqual(parsed.headers, ['Full Name', 'Email', 'City']);
  assert.deepEqual(parsed.rows[0], ['Aarav Mehta', 'aarav.mehta@example.com', 'Mumbai']);
});

test('format sniffing works without extension', () => {
  const json = parseUpload('data', Buffer.from('[{"A":1}]'));
  assert.equal(json.format, 'json');
  const xlsx = parseUpload('data', sampleXlsx());
  assert.equal(xlsx.format, 'xlsx');
});
