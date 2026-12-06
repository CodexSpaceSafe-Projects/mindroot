import type { FontId, MindNode } from './types'
import { nodeMarkdown, type InlineText } from './nodeMarkdown'

const CJK_SANS = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC"'
const CJK_SERIF = '"Songti SC", SimSun, "Noto Serif CJK SC", "Noto Serif SC"'
const SANS_FALLBACK = `${CJK_SANS}, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans Arabic", sans-serif`

export const FONT_FAMILY = `"Inter Variable", "Vazirmatn Variable", Inter, ${SANS_FALLBACK}`

/** Font stacks for each map, including fallbacks for Chinese and Persian text. */
const STACKS: Record<FontId, string> = {
  inter: FONT_FAMILY,
  vazirmatn: `"Vazirmatn Variable", "Inter Variable", Inter, ${SANS_FALLBACK}`,
  serif: `Georgia, "Times New Roman", "Vazirmatn Variable", "Noto Naskh Arabic", ${CJK_SERIF}, serif`,
  mono: `ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", "DejaVu Sans Mono", "Vazirmatn Variable", "Noto Sans Arabic", ${CJK_SANS}, monospace`,
}

export const NODE_CODE_FONT = STACKS.mono
export const nodeBoldWeight = (weight: number) => Math.max(700, weight + 100)

export const FONT_CHOICES: { id: FontId; name: string }[] = [
  { id: 'inter', name: 'Inter（默认）' },
  { id: 'vazirmatn', name: 'Vazirmatn（波斯语优先）' },
  { id: 'serif', name: '衬线字体' },
  { id: 'mono', name: '等宽字体' },
]

export function fontStack(id?: FontId): string {
  return (id && STACKS[id]) || FONT_FAMILY
}

let ctx: CanvasRenderingContext2D | null | undefined
function getCtx(): CanvasRenderingContext2D | null {
  if (ctx !== undefined) return ctx
  try {
    ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null
  } catch {
    ctx = null
  }
  return ctx
}

const widthCache = new Map<string, number>()

/** Call after web fonts finish loading so cached widths are re-measured. */
export function resetMeasureCache() {
  widthCache.clear()
  wrapCache.clear()
}

export function textWidth(s: string, font: string): number {
  const key = font + '|' + s
  const hit = widthCache.get(key)
  if (hit !== undefined) return hit
  const c = getCtx()
  let w: number
  if (c) {
    c.font = font
    w = c.measureText(s).width
  } else {
    const size = Number(/(\d+)px/.exec(font)?.[1] ?? 14)
    w = s.length * size * 0.56
  }
  if (widthCache.size > 20000) widthCache.clear()
  widthCache.set(key, w)
  return w
}

export interface Wrapped {
  lines: string[]
  width: number
}

interface WrappedNode extends Wrapped {
  rich?: { text: string; lines: InlineText[][] }
}

const wrapCache = new Map<string, WrappedNode>()

function rememberWrap(key: string, result: WrappedNode): WrappedNode {
  if (wrapCache.size > 5000) wrapCache.clear()
  wrapCache.set(key, result)
  return result
}

/** Greedy word wrap measured over source offsets, shared by plain and styled text. */
function wrapRanges(text: string, maxWidth: number, measure: (start: number, end: number) => number) {
  const ranges: { start: number; end: number }[] = []
  let paragraphStart = 0
  for (const para of text.split('\n')) {
    let line = ''
    let start = paragraphStart
    const widthOf = (value: string) => measure(start, start + value.trimEnd().length)
    const push = (value: string) => ranges.push({ start, end: start + value.length })
    for (const word of para.match(/\S+\s*|\s+/g) ?? []) {
      if (line && widthOf(line + word) > maxWidth) {
        push(line.trimEnd())
        start += line.length
        line = ''
      }
      line += word
      // Break over-long words at code point boundaries, including text without spaces.
      while (widthOf(line) > maxWidth) {
        let cut = 0
        for (const character of line) {
          const next = cut + character.length
          if (cut && measure(start, start + next) > maxWidth) break
          cut = next
        }
        if (cut === line.length) break
        push(line.slice(0, cut))
        start += cut
        line = line.slice(cut)
      }
    }
    push(line.trimEnd())
    paragraphStart += para.length + 1
  }
  return ranges
}

/** Greedy word wrap that also breaks over-long words. Explicit "\n" always breaks. */
export function wrapText(text: string, font: string, maxWidth: number): Wrapped {
  const key = font + '|' + maxWidth + '|' + text
  const hit = wrapCache.get(key)
  if (hit) return hit
  const measure = (start: number, end: number) => textWidth(text.slice(start, end), font)
  const ranges = wrapRanges(text, maxWidth, measure)
  return rememberWrap(key, {
    lines: ranges.map(({ start, end }) => text.slice(start, end)),
    width: ranges.reduce((width, { start, end }) => Math.max(width, measure(start, end)), 0),
  })
}

function wrapNodeMarkdown(raw: string, font: string, maxWidth: number, weight: number, size: number, family: string): WrappedNode {
  const key = 'markdown|' + font + '|' + maxWidth + '|' + raw
  const hit = wrapCache.get(key)
  if (hit) return hit
  const parsed = nodeMarkdown(raw)
  if (!parsed) return rememberWrap(key, wrapText(raw, font, maxWidth))
  let text = ''
  const spans = parsed.map((run) => {
    const start = text.length
    text += run.text
    const spanFont = `${run.italic ? 'italic ' : ''}${run.bold ? nodeBoldWeight(weight) : weight} ${size}px ${run.code ? NODE_CODE_FONT : family}`
    return { start, end: text.length, run, font: spanFont }
  })
  function slices(start: number, end: number) {
    const pieces: { run: InlineText; font: string }[] = []
    let lo = 0
    let hi = spans.length
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (spans[mid].end <= start) lo = mid + 1
      else hi = mid
    }
    for (let i = lo; i < spans.length && spans[i].start < end; i++) {
      const span = spans[i]
      pieces.push({
        run: { ...span.run, text: text.slice(Math.max(start, span.start), Math.min(end, span.end)) },
        font: span.font,
      })
    }
    return pieces
  }
  const measure = (start: number, end: number) =>
    slices(start, end).reduce((sum, piece) => sum + textWidth(piece.run.text, piece.font), 0)
  const ranges = wrapRanges(text, maxWidth, measure)
  return rememberWrap(key, {
    lines: ranges.map(({ start, end }) => text.slice(start, end)),
    width: ranges.reduce((width, { start, end }) => Math.max(width, measure(start, end)), 0),
    rich: { text, lines: ranges.map(({ start, end }) => slices(start, end).map(({ run }) => run)) },
  })
}

export const PLACEHOLDER = '新想法'

export interface NodeMetrics {
  w: number
  h: number
  lines: string[]
  rich?: WrappedNode['rich']
  font: string
  fontSize: number
  fontWeight: number
  lineH: number
  padX: number
  padY: number
  iconW: number
  badgeW: number
  imgW: number
  imgH: number
  /** Font family stack used to measure and draw this node. */
  family: string
}

const STYLE_BY_DEPTH = [
  { size: 20, weight: 700, padX: 22, padY: 13, minW: 120, maxText: 320 },
  { size: 16, weight: 600, padX: 16, padY: 9, minW: 72, maxText: 260 },
  { size: 14, weight: 500, padX: 12, padY: 7, minW: 48, maxText: 260 },
]

export function depthStyle(depth: number) {
  return STYLE_BY_DEPTH[Math.min(depth, 2)]
}

export function badgeCount(n: MindNode): number {
  return (n.notes?.trim() ? 1 : 0) + (n.link ? 1 : 0) + (n.checklist?.length ? 1 : 0) + (n.tags?.length ? 1 : 0) + (n.mapLink ? 1 : 0)
}

/** `textOverride` lets the editor measure the live draft while typing. */
export function measureNode(n: MindNode, depth: number, textOverride?: string, family: string = FONT_FAMILY): NodeMetrics {
  const st = depthStyle(depth)
  const font = `${st.weight} ${st.size}px ${family}`
  const lineH = Math.round(st.size * 1.4)
  const padX = n.shape === 'plain' ? Math.min(st.padX, 6) : st.padX
  const iconW = n.icon ? st.size + 8 : 0
  const badges = badgeCount(n)
  const badgeW = badges ? badges * 18 + 4 : 0
  const raw = textOverride ?? n.text
  const text = raw === '' ? PLACEHOLDER : raw
  const wrapped: WrappedNode = textOverride === undefined
    ? wrapNodeMarkdown(text, font, st.maxText, st.weight, st.size, family)
    : wrapText(text, font, st.maxText)
  let w = Math.max(st.minW, Math.ceil(wrapped.width) + iconW + badgeW + padX * 2 + 2)
  let imgW = 0
  let imgH = 0
  if (n.image) {
    imgW = Math.min(n.image.w, 220)
    imgH = Math.round((imgW * n.image.h) / n.image.w)
    if (imgH > 200) {
      imgH = 200
      imgW = Math.round((imgH * n.image.w) / n.image.h)
    }
    w = Math.max(w, imgW + padX * 2)
  }
  const h = wrapped.lines.length * lineH + st.padY * 2 + (imgH ? imgH + 8 : 0)
  return { w, h, lines: wrapped.lines, rich: wrapped.rich, font, fontSize: st.size, fontWeight: st.weight, lineH, padX, padY: st.padY, iconW, badgeW, imgW, imgH, family }
}
