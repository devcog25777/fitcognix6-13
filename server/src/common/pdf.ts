/**
 * A small dependency-free PDF writer (PDF 1.4, A4, built-in Helvetica) for GST invoices, payslips and
 * report exports. Text only — titles, key/value lines and paginated tables — which is all those documents
 * need. Built-in fonts use WinAnsi encoding, so ₹ is written as "Rs." and other non-Latin text is transliterated
 * to "?"; names in Kannada / Devanagari belong in the HTML invoice, which the browser prints with system fonts.
 */

export interface PdfColumn { key: string; label: string; width: number; align?: 'left' | 'right' }
export interface PdfTable { title?: string; columns: PdfColumn[]; rows: Record<string, unknown>[]; totals?: Record<string, unknown> }
export interface PdfDoc {
  title: string
  subtitle?: string
  /** Right-hand header lines (seller, GSTIN, dates…) */
  meta?: string[]
  /** Key/value lines printed under the header */
  lines?: [string, string][]
  tables?: PdfTable[]
  footer?: string
}

const PAGE_W = 595.28
const PAGE_H = 841.89
const M = 40

// Helvetica advance widths (per 1000 em) for the characters we print most; others fall back to 556.
const W: Record<string, number> = { ' ': 278, ',': 278, '.': 278, ':': 278, ';': 278, '-': 333, '/': 278, '(': 333, ')': 333, '%': 889, '#': 556, '&': 667, '+': 584, '|': 260, "'": 191, i: 222, l: 222, j: 222, f: 278, t: 278, r: 333, m: 833, w: 722, I: 278, M: 833, W: 944, '·': 278 }
const charW = (c: string, bold: boolean) => (W[c] ?? (/[A-Z]/.test(c) ? 667 : /[0-9]/.test(c) ? 556 : 500)) * (bold ? 1.05 : 1)
export const textWidth = (s: string, size: number, bold = false) => [...s].reduce((a, c) => a + charW(c, bold), 0) * size / 1000

/** Maps text to WinAnsi-safe Latin-1. */
export function pdfSafe(v: unknown) {
  return String(v ?? '')
    .replace(/₹\s?/g, 'Rs. ')
    .replace(/[−–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, '...')
    .replace(/✓/g, 'v')
    // eslint-disable-next-line no-control-regex
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?')
}
const esc = (s: string) => pdfSafe(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')

function fit(s: string, width: number, size: number, bold: boolean) {
  let t = pdfSafe(s)
  if (textWidth(t, size, bold) <= width) return t
  while (t.length > 1 && textWidth(t + '...', size, bold) > width) t = t.slice(0, -1)
  return t + '...'
}

class Pager {
  pages: string[][] = [[]]
  y = PAGE_H - M
  get ops() { return this.pages[this.pages.length - 1] }
  ensure(h: number) {
    if (this.y - h < M + 24) { this.pages.push([]); this.y = PAGE_H - M }
  }
  text(x: number, y: number, s: string, size = 10, bold = false, gray = 0) {
    this.ops.push(`BT ${gray ? `${gray} g ` : '0 g '}/${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${esc(s)}) Tj ET`)
  }
  rule(y: number, weight = 0.5, gray = 0.8) {
    this.ops.push(`${gray} G ${weight} w ${M} ${y.toFixed(2)} m ${(PAGE_W - M).toFixed(2)} ${y.toFixed(2)} l S`)
  }
}

export function pdfDocument(doc: PdfDoc): Buffer {
  const p = new Pager()
  // Header
  p.text(M, p.y - 14, 'FitCognix', 16, true)
  p.text(M, p.y - 34, doc.title, 13, true)
  if (doc.subtitle) p.text(M, p.y - 50, doc.subtitle, 9, false, 0.4)
  ;(doc.meta ?? []).forEach((line, n) => {
    const s = pdfSafe(line)
    p.text(PAGE_W - M - textWidth(s, 9), p.y - 14 - n * 12, s, 9, false, 0.35)
  })
  p.y -= Math.max(66, 24 + (doc.meta?.length ?? 0) * 12)
  p.rule(p.y + 8)
  for (const [k, v] of doc.lines ?? []) {
    p.ensure(14)
    p.text(M, p.y - 4, k, 9, false, 0.4)
    p.text(M + 150, p.y - 4, fit(v, PAGE_W - 2 * M - 150, 10, false), 10)
    p.y -= 14
  }
  for (const t of doc.tables ?? []) {
    p.y -= 10
    if (t.title) { p.ensure(40); p.text(M, p.y - 6, t.title, 11, true); p.y -= 20 }
    const total = t.columns.reduce((a, c) => a + c.width, 0)
    const scale = (PAGE_W - 2 * M) / total
    const xs: number[] = []
    t.columns.reduce((x, c) => { xs.push(x); return x + c.width * scale }, M)
    const row = (r: Record<string, unknown>, bold: boolean, size = 8.5, gray = 0) => {
      t.columns.forEach((c, n) => {
        const w = c.width * scale - 6
        const s = fit(String(r[c.key] ?? ''), w, size, bold)
        const x = c.align === 'right' ? xs[n] + w - textWidth(s, size, bold) : xs[n]
        p.text(x, p.y - 4, s, size, bold, gray)
      })
    }
    const head = () => { row(Object.fromEntries(t.columns.map((c) => [c.key, c.label.toUpperCase()])), true, 7.5, 0.4); p.rule(p.y - 8); p.y -= 16 }
    p.ensure(30)
    head()
    for (const r of t.rows) {
      if (p.y - 14 < M + 24) { p.pages.push([]); p.y = PAGE_H - M; head() }
      row(r, false)
      p.y -= 13
    }
    if (t.totals) { p.ensure(18); p.rule(p.y + 4, 1, 0); p.y -= 6; row(t.totals, true); p.y -= 14 }
  }
  if (doc.footer) { p.ensure(30); p.y -= 10; p.text(M, p.y - 4, fit(doc.footer, PAGE_W - 2 * M, 8, false), 8, false, 0.45) }

  // Assemble: 1 catalog, 2 pages, 3/4 fonts, then (page, content) pairs.
  const n = p.pages.length
  const objs: string[] = []
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>'
  objs[2] = `<< /Type /Pages /Count ${n} /Kids [${p.pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] >>`
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
  objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  p.pages.forEach((ops, i) => {
    const footer = `BT 0.55 g /F1 7.5 Tf ${M} 22 Td (${esc(`${doc.title} - page ${i + 1} of ${n}`)}) Tj ET`
    const stream = [...ops, footer].join('\n')
    objs[5 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`
    objs[6 + i * 2] = `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`
  })
  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'
  const offsets: number[] = []
  for (let k = 1; k < objs.length; k++) {
    offsets[k] = Buffer.byteLength(out, 'latin1')
    out += `${k} 0 obj\n${objs[k]}\nendobj\n`
  }
  const xref = Buffer.byteLength(out, 'latin1')
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R /Info << /Producer (FitCognix) /Title (${esc(doc.title)}) >> >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

/** A report table from arbitrary rows: column widths from content length, numbers right-aligned. */
export function tableFromRows(rows: Record<string, unknown>[], title?: string): PdfTable {
  const keys = Object.keys(rows[0] ?? { empty: '' })
  const columns = keys.map((k) => {
    const sample = rows.slice(0, 50).map((r) => pdfSafe(r[k]).length)
    const width = Math.min(30, Math.max(k.length * 0.8, 4, ...sample))
    const numeric = rows.length > 0 && rows.slice(0, 50).every((r) => r[k] === '' || r[k] == null || typeof r[k] === 'number')
    return { key: k, label: k, width, align: numeric ? ('right' as const) : ('left' as const) }
  })
  return { title, columns, rows }
}

export const inrText = (paiseOrRupees: number, isPaise = false) =>
  `Rs. ${(isPaise ? paiseOrRupees / 100 : paiseOrRupees).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
