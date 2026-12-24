// PDF text extraction helpers built on pdf.js.
// pdf.js returns loose text fragments with coordinates; a syllabus schedule
// only makes sense once those fragments are put back into rows.

/**
 * Group pdf.js text items into lines, top to bottom, left to right.
 * @param {{str:string, transform:number[], width?:number, height?:number}[]} items
 * @returns {string[]}
 */
export function linesFromTextItems(items, { yTolerance = 3 } = {}) {
  const pieces = items
    .filter((it) => it.str && it.str.trim())
    .map((it) => ({
      str: it.str,
      x: it.transform[4],
      y: it.transform[5],
      width: it.width ?? 0,
      size: it.height || Math.hypot(it.transform[2], it.transform[3]) || 10,
    }))
    .sort((a, b) => b.y - a.y || a.x - b.x);

  const rows = [];
  for (const p of pieces) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row.y - p.y) <= yTolerance) row.items.push(p);
    else rows.push({ y: p.y, items: [p] });
  }

  return rows.map((row) => {
    row.items.sort((a, b) => a.x - b.x);
    let text = '';
    let lastEnd = null;
    for (const p of row.items) {
      if (lastEnd != null) {
        const gap = p.x - lastEnd;
        if (gap > p.size * 1.5) text += '  '; // a column break
        else if (gap > p.size * 0.15 && !text.endsWith(' ') && !p.str.startsWith(' ')) text += ' ';
      }
      text += p.str;
      lastEnd = p.x + p.width;
    }
    return text.trim();
  });
}

/**
 * Read every page of a PDF into lines of text.
 * @param {object} pdfjsLib the pdf.js module (pdfjs-dist)
 * @param {ArrayBuffer|Uint8Array} data
 * @returns {Promise<string[]>}
 */
export async function extractPdfLines(pdfjsLib, data) {
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const lines = [];
  for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
    const page = await pdf.getPage(pageNo);
    const content = await page.getTextContent();
    lines.push(...linesFromTextItems(content.items));
  }
  return lines;
}
