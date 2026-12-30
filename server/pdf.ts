// Turns a document into a PDF with real text: it can be searched, copied and printed sharply.
import { existsSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { create as openFont, type Font } from 'fontkit'
import { lexer, type Token, type Tokens } from 'marked'
import PDF from 'pdfkit'
import { UPLOAD_DIR } from './db.ts'

const INK = '#1B2A35', MUTED = '#5A6B77', LINE = '#D5DCE2', SOFT = '#F1F4F6'
const MARGIN = 62, SIZE = 11
const at = join(import.meta.dirname, 'fonts'), file = (w: number) => readFileSync(join(at, `onest-${w}.ttf`))
let pieces: { regular: Buffer; bold: Buffer; font: Font } | null = null
const fonts = () => (pieces ??= { regular: file(400), bold: file(700), font: openFont(file(400)) as Font })

type Run = { text: string; bold?: boolean; italic?: boolean; strike?: boolean; code?: boolean; link?: string }
type Doc = PDFKit.PDFDocument
const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' }
const plain = (s: string) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, k) => ENTITY[k])

function inline(tokens: Token[] | undefined, base: Omit<Run, 'text'> = {}): Run[] {
  return (tokens ?? []).flatMap((x): Run[] => {
    const t = x as any
    if (t.type === 'strong') return inline(t.tokens, { ...base, bold: true })
    if (t.type === 'em') return inline(t.tokens, { ...base, italic: true })
    if (t.type === 'del') return inline(t.tokens, { ...base, strike: true })
    if (t.type === 'link') return inline(t.tokens, { ...base, link: /^(https?:|mailto:)/i.test(t.href) ? t.href : undefined })
    if (t.type === 'codespan') return [{ ...base, text: plain(t.text), code: true }]
    if (t.type === 'br') return [{ ...base, text: '\n' }]
    if (t.type === 'image') return t.text ? [{ ...base, text: t.text, italic: true }] : []
    if (t.type === 'html') return []
    if (t.tokens) return inline(t.tokens, base)
    return [{ ...base, text: plain(t.text ?? '').replace(/\n/g, ' ') }]
  })
}
/** What the font doesn't have, like emoji, is left out instead of leaving empty boxes. */
const known = (text: string) => [...text].filter((ch) => ch === '\n' || fonts().font.hasGlyphForCodePoint(ch.codePointAt(0)!)).join('')
function write(doc: Doc, runs: Run[], o: { x: number; width: number; size?: number; color?: string; accent: string; gap?: number }) {
  const parts = runs.map((r) => ({ ...r, text: known(r.text) })).filter((p) => p.text), size = o.size ?? SIZE
  if (!parts.length) return
  doc.x = o.x
  parts.forEach((p, i) => {
    doc.font(p.bold ? 'bold' : 'regular').fontSize(size).fillColor(p.link ? o.accent : p.code ? '#9A2D5E' : o.color ?? INK)
    doc.text(p.text, { width: o.width, lineGap: size * 0.34, continued: i < parts.length - 1, link: p.link ?? null, underline: !!p.link, strike: !!p.strike, oblique: !!p.italic } as PDFKit.Mixins.TextOptions)
  })
  doc.y += o.gap ?? 0
}
const bottom = (doc: Doc) => doc.page.height - MARGIN - 14
/** Keeps things that make no sense apart on the same page. */
const room = (doc: Doc, h: number) => { if (doc.y + h > bottom(doc)) doc.addPage() }

/** Pictures uploaded here. The ones on other websites are never downloaded by the server. */
function picture(src: string) {
  const file = /^\/uploads\//.test(src) ? join(UPLOAD_DIR, basename(src)) : ''
  if (!file || !existsSync(file)) return null
  const data = readFileSync(file), ok = (data[0] === 0x89 && data[1] === 0x50) || (data[0] === 0xff && data[1] === 0xd8)
  return ok ? data : null
}
function place(doc: Doc, src: string, x: number, width: number, most: number) {
  const data = picture(src)
  if (!data) return false
  try {
    const im = (doc as any).openImage(data) as { width: number; height: number }, k = Math.min(1, width / im.width, most / im.height), h = im.height * k
    room(doc, h); doc.image(data, x, doc.y, { width: im.width * k }); doc.y += h + 12; doc.x = x
    return true
  } catch { return false }
}

function blocks(doc: Doc, tokens: Token[], x: number, width: number, accent: string, color = INK) {
  for (const x0 of tokens) {
    const t = x0 as any
    if (t.type === 'heading') {
      const size = [21, 16.5, 13.5, 12, 11, 11][t.depth - 1]
      if (doc.y > MARGIN + 4) doc.y += size * 0.55
      room(doc, size * 3.4); write(doc, inline(t.tokens, { bold: true }), { x, width, size, accent, color, gap: size * 0.4 })
    } else if (t.type === 'paragraph' || t.type === 'text') {
      const images = (t.tokens ?? []).filter((y: any) => y.type === 'image'), drawn = new Set(images.filter((y: any) => place(doc, y.href, x, width, 420)))
      write(doc, inline((t.tokens ?? [t]).filter((y: any) => !drawn.has(y))), { x, width, accent, color, gap: t.type === 'text' ? 3 : 9 })
    } else if (t.type === 'list') {
      const list = t as Tokens.List
      list.items.forEach((item, i) => {
        room(doc, SIZE * 2)
        const y = doc.y, page = doc.bufferedPageRange().count
        if (item.task) { doc.lineWidth(1).roundedRect(x + 2, y + 2, 9, 9, 2).stroke(item.checked ? accent : MUTED); if (item.checked) doc.moveTo(x + 4, y + 6.6).lineTo(x + 6, y + 8.8).lineTo(x + 9.2, y + 4.4).lineWidth(1.3).stroke(accent) }
        else if (list.ordered) doc.font('bold').fontSize(SIZE).fillColor(accent).text(`${Number(list.start || 1) + i}.`, x - 6, y, { width: 20, align: 'right', lineBreak: false })
        else doc.circle(x + 7, y + SIZE * 0.66, 2).fill(accent)
        doc.y = doc.bufferedPageRange().count === page ? y : MARGIN
        blocks(doc, item.tokens.filter((y: any) => y.type !== 'checkbox'), x + 21, width - 21, accent, color)
        doc.y += 1.5
      })
      doc.y += 6
    } else if (t.type === 'blockquote') {
      room(doc, SIZE * 3)
      const y = doc.y, page = doc.bufferedPageRange().count
      blocks(doc, t.tokens, x + 16, width - 16, accent, MUTED)
      const from = doc.bufferedPageRange().count === page ? y : MARGIN
      doc.rect(x, from, 3, Math.max(8, doc.y - from - 8)).fill(LINE); doc.y += 4
    } else if (t.type === 'code') {
      for (const line of String(t.text).split('\n')) {
        doc.font('Courier').fontSize(9.5); const h = doc.heightOfString(line || ' ', { width: width - 24 }) + 3
        room(doc, h); const y = doc.y
        doc.rect(x, y, width, h).fill(SOFT); doc.fillColor(INK).font('Courier').fontSize(9.5).text(line || ' ', x + 12, y + 2, { width: width - 24 }); doc.y = y + h
      }
      doc.y += 11
    } else if (t.type === 'table') {
      const cols = t.header.length, w = width / cols, cell = (c: any, bold = false) => inline(c.tokens, bold ? { bold } : {})
      ;[t.header, ...t.rows].forEach((row: any[], i) => {
        const h = Math.max(...row.map((c) => { doc.font(i ? 'regular' : 'bold').fontSize(10); return doc.heightOfString(cell(c).map((r) => r.text).join('') || ' ', { width: w - 14, lineGap: 3.4 }) })) + 12
        room(doc, h); const y = doc.y
        if (!i) doc.rect(x, y, width, h).fill(SOFT)
        row.forEach((c, k) => { doc.y = y + 6; write(doc, cell(c, !i), { x: x + k * w + 7, width: w - 14, size: 10, accent, color }) })
        doc.y = y + h; doc.moveTo(x, doc.y).lineTo(x + width, doc.y).lineWidth(0.7).stroke(LINE)
      })
      doc.y += 13
    } else if (t.type === 'hr') { doc.y += 6; room(doc, 16); doc.moveTo(x, doc.y).lineTo(x + width, doc.y).lineWidth(0.8).stroke(LINE); doc.y += 14 }
  }
}

export type PdfInput = { title: string; body: string; url: string; by: string; company: string; logo: string; accent: string; language: string }
export function documentPdf(d: PdfInput): Promise<Buffer> {
  return new Promise((done, failed) => {
    const doc = new PDF({ size: 'A4', margin: MARGIN, bufferPages: true, info: { Title: d.title, Author: d.company, Creator: 'Baseplate' }, lang: d.language }), chunks: Buffer[] = [], width = doc.page.width - MARGIN * 2
    doc.on('data', (c: Buffer) => chunks.push(c)); doc.on('end', () => done(Buffer.concat(chunks))); doc.on('error', failed)
    doc.registerFont('regular', fonts().regular); doc.registerFont('bold', fonts().bold)
    // The company on top, small, so the document is what stands out.
    let x = MARGIN
    const logo = picture(d.logo), top = 40
    if (logo) try { doc.image(logo, x, top - 6, { fit: [22, 22], valign: 'center' } as PDFKit.Mixins.ImageOption); x += 30 } catch { /* a picture this can't read */ }
    doc.y = top; write(doc, [{ text: d.company, bold: true }], { x, width: width - 40, size: 10.5, accent: d.accent, color: MUTED })
    doc.y = 92; write(doc, [{ text: d.title, bold: true }], { x: MARGIN, width, size: 26, accent: d.accent, gap: 2 })
    write(doc, [{ text: d.by }], { x: MARGIN, width, size: 10.5, accent: d.accent, color: MUTED, gap: 8 })
    doc.rect(MARGIN, doc.y, 44, 3).fill(d.accent); doc.y += 24
    blocks(doc, lexer(d.body), MARGIN, width, d.accent)
    if (d.url) write(doc, [{ text: d.url, link: d.url }], { x: MARGIN, width, accent: d.accent })
    const { count } = doc.bufferedPageRange()
    for (let i = 0; i < count; i++) {
      doc.switchToPage(i); doc.page.margins.bottom = 0
      const y = doc.page.height - 42
      doc.y = y; write(doc, [{ text: d.title.length > 70 ? d.title.slice(0, 68) + '…' : d.title }], { x: MARGIN, width: width - 90, size: 9, accent: d.accent, color: MUTED })
      doc.font('regular').fontSize(9).fillColor(MUTED).text(d.language === 'es' ? `${i + 1} de ${count}` : `${i + 1} of ${count}`, MARGIN, y, { width, align: 'right', lineBreak: false })
    }
    doc.end()
  })
}
