function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function columnRefToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Z]/gi, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

async function decompressDeflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error(
      'This browser cannot decompress .xlsx workbooks natively. Please export your sheet as .csv and upload again.',
    );
  }
  const stream = new Blob([new Uint8Array(bytes)])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

interface ZipEntry {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  localHeaderOffset: number;
}

function readZipCentralDirectory(data: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let eocdOffset = -1;
  const minOffset = Math.max(0, data.length - 65_557);
  for (let i = data.length - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid .xlsx archive: missing ZIP central directory.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let offset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  const entries = new Map<string, ZipEntry>();

  for (let i = 0; i < totalEntries; i += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const compressionMethod = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const fileNameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);

    const name = decoder.decode(data.subarray(offset + 46, offset + 46 + fileNameLen));
    entries.set(name, {
      name,
      compressionMethod,
      compressedSize,
      localHeaderOffset,
    });
    offset += 46 + fileNameLen + extraLen + commentLen;
  }

  return entries;
}

async function readZipEntryText(data: Uint8Array, entry: ZipEntry): Promise<string> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const lh = entry.localHeaderOffset;
  if (view.getUint32(lh, true) !== 0x04034b50) {
    throw new Error(`Invalid ZIP local header for ${entry.name}`);
  }
  const fileNameLen = view.getUint16(lh + 26, true);
  const extraLen = view.getUint16(lh + 28, true);
  const dataStart = lh + 30 + fileNameLen + extraLen;
  const compressed = data.subarray(dataStart, dataStart + entry.compressedSize);

  let rawBytes: Uint8Array;
  if (entry.compressionMethod === 0) {
    rawBytes = compressed;
  } else if (entry.compressionMethod === 8) {
    rawBytes = await decompressDeflateRaw(compressed);
  } else {
    throw new Error(`Unsupported .xlsx compression method (${entry.compressionMethod})`);
  }

  return new TextDecoder('utf-8').decode(rawBytes);
}

function parseSharedStrings(xmlText: string): string[] {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const items = Array.from(doc.getElementsByTagName('si'));
  return items.map((si) => {
    const tNodes = Array.from(si.getElementsByTagName('t'));
    return tNodes.map((n) => n.textContent ?? '').join('');
  });
}

function parseXlsxWorksheetXml(xmlText: string, sharedStrings: string[]): string {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const rowNodes = Array.from(doc.getElementsByTagName('row'));
  const csvLines: string[] = [];

  for (const rowNode of rowNodes) {
    const cellNodes = Array.from(rowNode.getElementsByTagName('c'));
    const cells: string[] = [];
    let fallbackIdx = 0;

    for (const c of cellNodes) {
      const ref = c.getAttribute('r');
      const colIdx = ref ? columnRefToIndex(ref) : fallbackIdx;
      fallbackIdx = colIdx + 1;
      while (cells.length <= colIdx) {
        cells.push('');
      }

      const cellType = c.getAttribute('t');
      let value = '';
      if (cellType === 'inlineStr') {
        value = c.getElementsByTagName('t')[0]?.textContent ?? '';
      } else {
        const rawV = c.getElementsByTagName('v')[0]?.textContent ?? '';
        if (cellType === 's') {
          const idx = Number(rawV);
          value = Number.isInteger(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx]! : '';
        } else {
          value = rawV;
        }
      }
      cells[colIdx] = value.trim();
    }

    if (cells.some((cell) => cell.length > 0)) {
      csvLines.push(cells.map(escapeCsvCell).join(','));
    }
  }

  return csvLines.join('\n');
}

function parseExcelXml2003(xmlText: string): string {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const rows = Array.from(doc.getElementsByTagName('Row'));
  if (rows.length === 0) {
    throw new Error('Could not find worksheet rows in the uploaded .xls XML file.');
  }

  const csvLines: string[] = [];
  for (const row of rows) {
    const cells: string[] = [];
    const cellNodes = Array.from(row.getElementsByTagName('Cell'));
    for (const cell of cellNodes) {
      const explicitIdx = cell.getAttribute('ss:Index') ?? cell.getAttribute('Index');
      if (explicitIdx) {
        const target = Math.max(0, Number(explicitIdx) - 1);
        while (cells.length < target) {
          cells.push('');
        }
      }
      const dataNode = cell.getElementsByTagName('Data')[0];
      cells.push((dataNode?.textContent ?? cell.textContent ?? '').trim());
    }
    if (cells.some((c) => c.length > 0)) {
      csvLines.push(cells.map(escapeCsvCell).join(','));
    }
  }

  return csvLines.join('\n');
}

/**
 * Parses uploaded .csv, .xlsx (OOXML), or XML-based .xls files into normalized CSV text
 * so existing server-side preview and import validation endpoints process all formats uniformly.
 */
export async function parseUploadedSpreadsheetToCsv(file: File): Promise<string> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.csv') || lowerName.endsWith('.txt')) {
    return file.text();
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // Detect OOXML (.xlsx ZIP archive starting with PK\x03\x04)
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const entries = readZipCentralDirectory(bytes);
    const sharedStringsEntry = entries.get('xl/sharedStrings.xml');
    const sharedStrings = sharedStringsEntry
      ? parseSharedStrings(await readZipEntryText(bytes, sharedStringsEntry))
      : [];

    const sheetEntry =
      entries.get('xl/worksheets/sheet1.xml') ??
      Array.from(entries.entries()).find(([name]) =>
        /^xl\/worksheets\/sheet\d+\.xml$/i.test(name),
      )?.[1];

    if (!sheetEntry) {
      throw new Error('No worksheet found inside the uploaded .xlsx workbook.');
    }

    const sheetXml = await readZipEntryText(bytes, sheetEntry);
    const csv = parseXlsxWorksheetXml(sheetXml, sharedStrings);
    if (!csv.trim()) {
      throw new Error('The uploaded Excel worksheet is empty.');
    }
    return csv;
  }

  // Detect legacy binary BIFF8 .xls (OLE2 compound document header D0 CF 11 E0)
  if (bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11) {
    throw new Error(
      'Legacy binary .xls (Excel 97-2003) files are not supported directly. Please save as .xlsx or .csv and upload again.',
    );
  }

  const text = new TextDecoder('utf-8').decode(bytes);
  if (text.includes('<Workbook') || text.includes('<Row')) {
    return parseExcelXml2003(text);
  }

  return text;
}
