import { Lexer, marked, type Token } from 'marked'

interface InlineStyle {
  bold?: true
  italic?: true
  strike?: true
  code?: true
}

export interface InlineText extends InlineStyle {
  text: string
}

/** Parse a small inline subset into text only. Unsupported tokens keep their literal spelling. */
export function nodeMarkdown(text: string): InlineText[] | null {
  if (!/[\\*_`~]/.test(text)) return null
  const runs: InlineText[] = []
  const append = (value: string, style: InlineStyle) => {
    const last = runs.at(-1)
    if (last && last.bold === style.bold && last.italic === style.italic && last.strike === style.strike && last.code === style.code) {
      last.text += value
    } else if (value) {
      runs.push({ text: value, ...style })
    }
  }
  const collect = (tokens: Token[], style: InlineStyle) => {
    for (const token of tokens) {
      switch (token.type) {
        case 'strong': collect(token.tokens ?? [], { ...style, bold: true }); break
        case 'em': collect(token.tokens ?? [], { ...style, italic: true }); break
        case 'del': collect(token.tokens ?? [], { ...style, strike: true }); break
        case 'codespan': append(token.text, { ...style, code: true }); break
        case 'escape': append(token.text, style); break
        default: append(token.raw, style)
      }
    }
  }
  try {
    collect(Lexer.lexInline(text, { ...marked.defaults, gfm: true }), {})
  } catch {
    // A malformed or excessively nested label is still usable as literal text.
    return null
  }
  const single = runs.length === 1 ? runs[0] : null
  if (!runs.length || (single?.text === text && !single.bold && !single.italic && !single.strike && !single.code)) return null
  return runs
}
