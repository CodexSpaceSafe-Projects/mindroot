import type { MapDoc } from '../../../core/types'
import type { ChatMessage } from './client'

/** Only this much of a map is ever sent to a model: the selected branch, capped. */
export const MAX_IDEAS = 200

const clip = (s: string, n = 300) => s.replace(/\s+/g, ' ').trim().slice(0, n)

/** Texts of the ancestors of `id`, from the central idea down (not including the node itself). */
function pathTo(doc: MapDoc, id: string): string[] {
  const out: string[] = []
  for (let p = doc.nodes[id]?.parentId; p; p = doc.nodes[p]?.parentId ?? null) out.unshift(clip(doc.nodes[p].text) || '（空）')
  return out
}

/** The branch of `id` as an indented list, at most `limit` ideas. */
export function branchOutline(doc: MapDoc, id: string, limit = MAX_IDEAS): string {
  const lines: string[] = []
  let total = 0
  let shown = 0
  const walk = (nid: string, depth: number) => {
    total++
    if (shown < limit) {
      lines.push(`${'  '.repeat(depth)}- ${clip(doc.nodes[nid].text) || '（空）'}`)
      shown++
    }
    for (const c of doc.nodes[nid].children) walk(c, depth + 1)
  }
  walk(id, 0)
  if (total > shown) lines.push(`（另有 ${total - shown} 个节点未显示）`)
  return lines.join('\n')
}

const BASE = '你负责协助制作思维导图。请只返回符合格式的 JSON。默认使用简体中文。为保持现有思维导图的语言一致，如果它明确使用其他语言，请沿用该语言。'
const WITH_NOTES = '回复格式为 {"items":[{"text":"节点标题","notes":"补充说明"}]}。仅当说明提供了标题之外的有用详情时才添加 notes，可用 Markdown，至多 200 个字符。'

function context(doc: MapDoc, id: string): string {
  const path = pathTo(doc, id)
  return `${path.length ? `从中心节点出发的路径： ${path.join(' > ')}\n\n` : ''}选中的节点及其子节点：\n${branchOutline(doc, id)}`
}

export function expandMessages(doc: MapDoc, id: string): ChatMessage[] {
  return [
    { role: 'system', content: `${BASE} 为选中的节点建议 3 到 7 个直接子节点。每个节点简短且与现有节点不同，中文最多 20 个字，其他语言最多 8 个词。${WITH_NOTES}` },
    { role: 'user', content: context(doc, id) },
  ]
}

export function gapsMessages(doc: MapDoc, id: string): ChatMessage[] {
  return [
    { role: 'system', content: `${BASE} 找出选中节点下尚未涉及的 3 到 6 个重要主题。每个主题应简短，中文最多 20 个字，其他语言最多 8 个词。${WITH_NOTES}` },
    { role: 'user', content: context(doc, id) },
  ]
}

export function summarizeMessages(doc: MapDoc, id: string): ChatMessage[] {
  return [
    { role: 'system', content: `${BASE} 用 2 到 5 句话总结选中的节点及其所有子节点。可使用 Markdown。回复格式为 {"text": "…"}.` },
    { role: 'user', content: context(doc, id) },
  ]
}

export function rewriteMessages(doc: MapDoc, id: string): ChatMessage[] {
  return [
    { role: 'system', content: `${BASE} 改写选中的节点文本，使其更清楚、更简洁，并保留原意。回复格式为 {"text": "…"}.` },
    { role: 'user', content: `${context(doc, id)}\n\n待改写的文本： ${clip(doc.nodes[id].text, 500) || '（空）'}` },
  ]
}

/** Only this much of a pasted text is sent to a model. */
export const MAX_SOURCE_CHARS = 12_000

/** A whole new map from a topic or from a pasted text. */
export function generateMessages(source: string): ChatMessage[] {
  const text = source.trim().slice(0, MAX_SOURCE_CHARS)
  return [
    {
      role: 'system',
      content:
        '你负责制作思维导图。请只返回符合格式的 JSON。默认使用简体中文，如果用户明确指定了输出语言，请按指定语言生成。' +
        '输入为简短主题或问题时，根据已有知识生成该主题的思维导图。' +
        '输入为长文本（笔记、文章或转录稿）时，思维导图应当忠实概括原文。' +
        '思维导图应有简短标题和 4 到 7 个主分支，每个分支包含 2 到 5 个节点。可在需要时增加第三级。' +
        '总节点数最多 60 个。使用短语作为节点文本，中文最多 20 个字，其他语言最多 8 个词。' +
        '回复格式为 {"title": "…", "children": [{"text": "…", "children": [{"text": "…"}]}]}.',
    },
    { role: 'user', content: text },
  ]
}
