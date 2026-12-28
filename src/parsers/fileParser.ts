import type { RawTableData } from '../types';
import { createId } from '../utils/dates';

type PdfJsModule = typeof import('pdfjs-dist');
let pdfjsPromise: Promise<PdfJsModule> | null = null;

async function loadPdfJs(): Promise<PdfJsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]).then(([lib, workerMod]) => {
      lib.GlobalWorkerOptions.workerSrc = workerMod.default;
      return lib;
    });
  }
  return pdfjsPromise;
}

function normalizeCellText(text: string): string {
  return text
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function isColoredBg(style: string | null | undefined): boolean {
  if (!style) return false;
  const m = style.match(/background(?:-color)?\s*:\s*([^;]+)/i);
  if (!m) return false;
  const val = m[1].trim().toLowerCase();
  if (!val || val === 'transparent' || val === 'none' || val === 'white' || val === '#fff' || val === '#ffffff') {
    return false;
  }
  const rgb = val.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (rgb) {
    const [r, g, b] = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    return !(r > 242 && g > 242 && b > 242);
  }
  return true;
}

function extractCellLinesFromHtml(cell: HTMLTableCellElement): string {
  const clone = cell.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  clone.querySelectorAll('p, div, li').forEach((el) => {
    el.append('\n');
  });
  return normalizeCellText(clone.textContent ?? '');
}

/**
 * Estrae tabelle reali da un file .docx usando mammoth.js lato client.
 */
export async function extractTablesFromDocx(file: File): Promise<RawTableData[]> {
  const mammothModule = await import('mammoth');
  const mammoth = mammothModule.default ?? mammothModule;
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.convertToHtml({ arrayBuffer });
  const parser = new DOMParser();
  const doc = parser.parseFromString(result.value, 'text/html');
  const tableEls = Array.from(doc.querySelectorAll('table'));

  return tableEls
    .map((table) => {
      const rows = Array.from(table.querySelectorAll('tr'))
        .map((tr) =>
          Array.from(tr.querySelectorAll('th, td')).map((cell) => ({
            text: extractCellLinesFromHtml(cell as HTMLTableCellElement),
            highlight: isColoredBg(cell.getAttribute('style')) || cell.hasAttribute('bgcolor'),
          }))
        )
        .filter((row) => row.some((c) => c.text.length > 0));

      return {
        id: createId('tbl'),
        rows,
      };
    })
    .filter((t) => t.rows.length > 0);
}

interface TextItemBox {
  str: string;
  x: number;
  y: number; // top-down Y (0 = top of page)
  w: number;
  h: number;
}

interface RectBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isBlueFill?: boolean;
}

function clusterValues(values: number[], tolerance = 4): number[] {
  if (values.length === 0) return [];
  const sorted = [...values].sort((a, b) => a - b);
  const clusters: number[][] = [[sorted[0]]];
  for (let i = 1; i < sorted.length; i++) {
    const last = clusters[clusters.length - 1];
    if (sorted[i] - last[last.length - 1] <= tolerance) {
      last.push(sorted[i]);
    } else {
      clusters.push([sorted[i]]);
    }
  }
  return clusters.map((c) => c.reduce((a, b) => a + b, 0) / c.length);
}

function joinTextItemsInCell(items: TextItemBox[]): string {
  if (items.length === 0) return '';
  // Raggruppa per riga Y con tolleranza relativa all'altezza font
  const sortedByY = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: TextItemBox[][] = [];

  for (const item of sortedByY) {
    const lastLine = lines[lines.length - 1];
    if (!lastLine) {
      lines.push([item]);
      continue;
    }
    const avgY = lastLine.reduce((s, it) => s + it.y, 0) / lastLine.length;
    const tol = Math.max(4, item.h * 0.55);
    if (Math.abs(item.y - avgY) <= tol) {
      lastLine.push(item);
    } else {
      lines.push([item]);
    }
  }

  return normalizeCellText(
    lines
      .map((line) => {
        line.sort((a, b) => a.x - b.x);
        let out = '';
        for (let i = 0; i < line.length; i++) {
          const cur = line[i];
          if (i > 0) {
            const prev = line[i - 1];
            const gap = cur.x - (prev.x + prev.w);
            if (gap > Math.max(1.5, cur.h * 0.16) && !out.endsWith(' ') && !cur.str.startsWith(' ')) {
              out += ' ';
            }
          }
          out += cur.str;
        }
        return out.replace(/\s+/g, ' ').trim();
      })
      .filter(Boolean)
      .join('\n')
  );
}

function isBluishColor(args: unknown[]): boolean {
  if (!args || args.length === 0) return false;
  // Supporta RGB [r, g, b] in range 0..1 o 0..255 o hex
  let r = 1;
  let g = 1;
  let b = 1;
  if (typeof args[0] === 'string' && args[0].startsWith('#') && args[0].length === 7) {
    r = parseInt(args[0].slice(1, 3), 16) / 255;
    g = parseInt(args[0].slice(3, 5), 16) / 255;
    b = parseInt(args[0].slice(5, 7), 16) / 255;
  } else if (args.length >= 3 && typeof args[0] === 'number' && typeof args[1] === 'number' && typeof args[2] === 'number') {
    r = args[0] > 1 ? args[0] / 255 : args[0];
    g = args[1] > 1 ? args[1] / 255 : args[1];
    b = args[2] > 1 ? args[2] / 255 : args[2];
  } else {
    return false;
  }
  const isWhite = r > 0.94 && g > 0.94 && b > 0.94;
  if (isWhite) return false;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max - min > 0.08;
}

type Matrix = [number, number, number, number, number, number];

function multiplyMatrix(m1: Matrix, m2: Matrix): Matrix {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyMatrix(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/**
 * Estrae segmenti orizzontali/verticali e rettangoli riempiti dalla operator list PDF
 * tenendo conto dello stack CTM (transform/save/restore) e del formato constructPath di pdfjs-dist v6.
 */
async function extractVectorGeometry(
  pdfjsLib: PdfJsModule,
  page: import('pdfjs-dist').PDFPageProxy,
  pageWidth: number,
  pageHeight: number
): Promise<{ hLines: { y: number; x1: number; x2: number }[]; vLines: { x: number; y1: number; y2: number }[]; fills: RectBox[] }> {
  const hLines: { y: number; x1: number; x2: number }[] = [];
  const vLines: { x: number; y1: number; y2: number }[] = [];
  const fills: RectBox[] = [];

  try {
    const opList = await page.getOperatorList();
    const OPS = pdfjsLib.OPS as Record<string, number>;

    const ctmStack: Matrix[] = [];
    let ctm: Matrix = [1, 0, 0, 1, 0, 0];
    let fillColorIsColored = false;
    const fillColorStack: boolean[] = [];

    const recordSegment = (ax: number, ay: number, bx: number, by: number) => {
      const [px1, py1Pdf] = applyMatrix(ctm, ax, ay);
      const [px2, py2Pdf] = applyMatrix(ctm, bx, by);
      const y1 = pageHeight - py1Pdf;
      const y2 = pageHeight - py2Pdf;
      if (Math.abs(y1 - y2) <= 1.8 && Math.abs(px2 - px1) > 14) {
        hLines.push({ y: (y1 + y2) / 2, x1: Math.min(px1, px2), x2: Math.max(px1, px2) });
      } else if (Math.abs(px2 - px1) <= 1.8 && Math.abs(y2 - y1) > 9) {
        vLines.push({ x: (px1 + px2) / 2, y1: Math.min(y1, y2), y2: Math.max(y1, y2) });
      }
    };

    const recordRect = (rx1: number, ry1: number, rx2: number, ry2: number, asFill: boolean) => {
      const [px1, py1Pdf] = applyMatrix(ctm, rx1, ry1);
      const [px2, py2Pdf] = applyMatrix(ctm, rx2, ry2);
      const x1 = Math.min(px1, px2);
      const x2 = Math.max(px1, px2);
      const yTop = pageHeight - Math.max(py1Pdf, py2Pdf);
      const yBot = pageHeight - Math.min(py1Pdf, py2Pdf);
      const rw = x2 - x1;
      const rh = yBot - yTop;

      // Ignora il rettangolo di sfondo dell'intera pagina
      if (rw >= pageWidth * 0.92 && rh >= pageHeight * 0.92) return;

      if (rw > 14 && rh < 3.5) {
        hLines.push({ y: (yTop + yBot) / 2, x1, x2 });
      } else if (rh > 9 && rw < 3.5) {
        vLines.push({ x: (x1 + x2) / 2, y1: yTop, y2: yBot });
      } else if (rw > 20 && rh > 10 && asFill && fillColorIsColored) {
        fills.push({ x1, y1: yTop, x2, y2: yBot, isBlueFill: true });
      }
    };

    const isDrawFill = (op: number) =>
      op === OPS.fill || op === OPS.eoFill || op === OPS.fillStroke || op === OPS.eoFillStroke;
    const isDrawStroke = (op: number) =>
      op === OPS.stroke || op === OPS.closeStroke || op === OPS.fillStroke || op === OPS.eoFillStroke;

    for (let i = 0; i < opList.fnArray.length; i++) {
      const fn = opList.fnArray[i];
      const args = opList.argsArray[i];

      if (fn === OPS.save) {
        ctmStack.push([...ctm]);
        fillColorStack.push(fillColorIsColored);
      } else if (fn === OPS.restore) {
        if (ctmStack.length > 0) ctm = ctmStack.pop()!;
        if (fillColorStack.length > 0) fillColorIsColored = fillColorStack.pop()!;
      } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
        ctm = multiplyMatrix(ctm, args as Matrix);
      } else if (fn === OPS.setFillRGBColor) {
        fillColorIsColored = isBluishColor(args);
      } else if (fn === OPS.setFillGray) {
        fillColorIsColored = false;
      } else if (fn === OPS.constructPath && Array.isArray(args)) {
        const drawOp = args[0] as number;
        const shouldFill = isDrawFill(drawOp);
        const shouldStroke = isDrawStroke(drawOp);
        if (!shouldFill && !shouldStroke) continue;

        const pathContainers = args[1];
        const pathData = Array.isArray(pathContainers) ? pathContainers[0] : null;
        if (!pathData) continue;

        // pdfjs-dist v6: encoded Float32Array [0, x, y, 1, x, y, ..., 4]
        const arr = Array.from(pathData as ArrayLike<number>);
        let idx = 0;
        let cx = 0;
        let cy = 0;
        let sx = 0;
        let sy = 0;
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        let isSingleClosedRect = true;
        let lineCount = 0;

        while (idx < arr.length) {
          const cmd = arr[idx++];
          if (cmd === 0) {
            // moveTo
            cx = arr[idx++];
            cy = arr[idx++];
            sx = cx;
            sy = cy;
            minX = Math.min(minX, cx);
            minY = Math.min(minY, cy);
            maxX = Math.max(maxX, cx);
            maxY = Math.max(maxY, cy);
          } else if (cmd === 1) {
            // lineTo
            const nx = arr[idx++];
            const ny = arr[idx++];
            if (Math.abs(nx - cx) > 0.5 && Math.abs(ny - cy) > 0.5) isSingleClosedRect = false;
            if (shouldStroke) recordSegment(cx, cy, nx, ny);
            cx = nx;
            cy = ny;
            minX = Math.min(minX, cx);
            minY = Math.min(minY, cy);
            maxX = Math.max(maxX, cx);
            maxY = Math.max(maxY, cy);
            lineCount++;
          } else if (cmd === 2) {
            // curveTo (6 coords)
            isSingleClosedRect = false;
            idx += 6;
          } else if (cmd === 3) {
            // quadraticCurveTo / rect fallback (4 coords)
            isSingleClosedRect = false;
            idx += 4;
          } else if (cmd === 4) {
            // closePath
            if (shouldStroke) recordSegment(cx, cy, sx, sy);
          } else {
            break;
          }
        }

        if (isSingleClosedRect && lineCount >= 3 && Number.isFinite(minX) && Number.isFinite(maxX)) {
          recordRect(minX, minY, maxX, maxY, shouldFill);
        }
      }
    }
  } catch {
    // Fallback silenzioso al clustering X/Y se getOperatorList fallisce
  }

  return { hLines, vLines, fills };
}

/**
 * Ricostruisce le tabelle da una pagina PDF raggruppando righe collegate dalle linee vettoriali
 * (se presenti) oppure da clustering spaziale X/Y.
 */
function buildTablesFromGeometry(
  textItems: TextItemBox[],
  hLines: { y: number; x1: number; x2: number }[],
  vLines: { x: number; y1: number; y2: number }[],
  fills: RectBox[],
  pageNumber: number
): RawTableData[] {
  // Trova gruppi verticali di righe orizzontali vicine (ogni tabella è una banda Y separata!)
  const sortedH = [...hLines].sort((a, b) => a.y - b.y);
  const hClusters = clusterValues(
    sortedH.map((l) => l.y),
    4.5
  );

  if (hClusters.length >= 3 && vLines.length >= 2) {
    // Raggruppa le bande Y consecutive che condividono linee verticali (tabella 1 vs tabella 2 nella stessa pagina)
    interface TableBand {
      yEdges: number[];
      xEdges: number[];
    }
    const bands: TableBand[] = [];
    let currentYEdges: number[] = [hClusters[0]];

    const hasVerticalBridge = (yA: number, yB: number): boolean => {
      if (yB - yA < 8) return true;
      return vLines.some((v) => v.y1 <= yA + 6 && v.y2 >= yB - 6);
    };

    for (let i = 1; i < hClusters.length; i++) {
      const prevY = currentYEdges[currentYEdges.length - 1];
      const curY = hClusters[i];
      if (curY - prevY <= 6) continue;
      if (hasVerticalBridge(prevY, curY)) {
        currentYEdges.push(curY);
      } else {
        if (currentYEdges.length >= 2) {
          const yMin = currentYEdges[0];
          const yMax = currentYEdges[currentYEdges.length - 1];
          const relevantV = vLines.filter((v) => v.y2 >= yMin - 5 && v.y1 <= yMax + 5);
          const xEdges = clusterValues(relevantV.map((v) => v.x), 5);
          if (xEdges.length >= 3) {
            bands.push({ yEdges: currentYEdges, xEdges });
          }
        }
        currentYEdges = [curY];
      }
    }

    if (currentYEdges.length >= 2) {
      const yMin = currentYEdges[0];
      const yMax = currentYEdges[currentYEdges.length - 1];
      const relevantV = vLines.filter((v) => v.y2 >= yMin - 5 && v.y1 <= yMax + 5);
      const xEdges = clusterValues(relevantV.map((v) => v.x), 5);
      if (xEdges.length >= 3) {
        bands.push({ yEdges: currentYEdges, xEdges });
      }
    }

    const tables: RawTableData[] = [];
    for (const band of bands) {
      const rows: { text: string; highlight?: boolean }[][] = [];
      for (let r = 0; r < band.yEdges.length - 1; r++) {
        const yTop = band.yEdges[r];
        const yBot = band.yEdges[r + 1];
        if (yBot - yTop < 8) continue;

        const rowCells: { text: string; highlight?: boolean }[] = [];
        for (let c = 0; c < band.xEdges.length - 1; c++) {
          const xLeft = band.xEdges[c];
          const xRight = band.xEdges[c + 1];
          if (xRight - xLeft < 15) continue;

          const cellItems = textItems.filter((it) => {
            const cx = it.x + it.w / 2;
            const cy = it.y + it.h * 0.35;
            return cx >= xLeft - 2 && cx <= xRight + 2 && cy >= yTop - 2 && cy <= yBot + 2;
          });

          const cellMidX = (xLeft + xRight) / 2;
          const cellMidY = (yTop + yBot) / 2;
          const highlight = fills.some(
            (f) =>
              f.isBlueFill &&
              cellMidX >= f.x1 - 2 &&
              cellMidX <= f.x2 + 2 &&
              cellMidY >= f.y1 - 2 &&
              cellMidY <= f.y2 + 2
          );

          rowCells.push({
            text: joinTextItemsInCell(cellItems),
            highlight,
          });
        }

        if (rowCells.some((cell) => cell.text.length > 0)) {
          rows.push(rowCells);
        }
      }

      if (rows.length >= 2) {
        tables.push({
          id: createId('tbl'),
          page: pageNumber,
          rows,
        });
      }
    }

    if (tables.length > 0) {
      return tables;
    }
  }

  // Fallback spaziale se il PDF non contiene linee vettoriali leggibili
  return buildFallbackTablesFromText(textItems, pageNumber);
}

function buildFallbackTablesFromText(textItems: TextItemBox[], pageNumber: number): RawTableData[] {
  if (textItems.length === 0) return [];
  const xStarts = clusterValues(textItems.map((it) => it.x), 24);
  if (xStarts.length < 3) return [];

  const sortedByY = [...textItems].sort((a, b) => a.y - b.y || a.x - b.x);
  const rowsItems: TextItemBox[][] = [];
  for (const it of sortedByY) {
    const last = rowsItems[rowsItems.length - 1];
    if (!last || Math.abs(it.y - last[0].y) > 10) {
      rowsItems.push([it]);
    } else {
      last.push(it);
    }
  }

  const rows = rowsItems
    .map((lineItems) => {
      const cells: { text: string; highlight?: boolean }[] = xStarts.map(() => ({ text: '' }));
      for (const it of lineItems) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < xStarts.length; i++) {
          const d = Math.abs(it.x - xStarts[i]);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        cells[bestIdx].text = normalizeCellText(`${cells[bestIdx].text} ${it.str}`);
      }
      return cells;
    })
    .filter((r) => r.some((c) => c.text.length > 0));

  return rows.length >= 2 ? [{ id: createId('tbl'), page: pageNumber, rows }] : [];
}

/**
 * Estrae tabelle da un file .pdf interamente lato client con pdfjs-dist.
 */
export async function extractTablesFromPdf(file: File): Promise<RawTableData[]> {
  const pdfjsLib = await loadPdfJs();
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;
  const allTables: RawTableData[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();

    const textItems: TextItemBox[] = [];
    for (const raw of textContent.items) {
      if (!('str' in raw) || !raw.str || !raw.str.trim()) continue;
      const tx = raw.transform as number[];
      const x = tx[4];
      const yBottom = tx[5];
      const h = Math.max(8, Math.abs(raw.height || tx[3] || 10));
      const yTop = viewport.height - yBottom - h;
      textItems.push({
        str: raw.str,
        x,
        y: yTop,
        w: raw.width || raw.str.length * (h * 0.5),
        h,
      });
    }

    const { hLines, vLines, fills } = await extractVectorGeometry(pdfjsLib, page, viewport.width, viewport.height);
    const pageTables = buildTablesFromGeometry(textItems, hLines, vLines, fills, p);
    allTables.push(...pageTables);
  }

  return allTables;
}

export async function extractTablesFromFile(file: File): Promise<RawTableData[]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.docx')) {
    return extractTablesFromDocx(file);
  }
  if (lower.endsWith('.pdf')) {
    return extractTablesFromPdf(file);
  }
  throw new Error('Formato non supportato. Carica un file .docx oppure .pdf.');
}
