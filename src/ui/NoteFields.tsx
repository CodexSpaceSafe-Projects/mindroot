import type { ComponentProps } from 'react'
import type { MindNode } from '../core/types'
import { commit } from '../state/doc'
import { NotesView } from './NotesView'

export function NoteFormat({ node, onChange }: { node: MindNode; onChange?: () => void }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-muted"
      title="支持标题、列表、粗体、代码、链接和公式">
      <input type="checkbox" className="h-3.5 w-3.5 accent-[var(--accent)]" checked={node.notesFmt === 'md'} onChange={(e) => {
        const markdown = e.target.checked
        commit((d) => {
          const current = d.nodes[node.id]
          if (!current) return
          if (markdown) current.notesFmt = 'md'
          else delete current.notesFmt
        })
        onChange?.()
      }} />
      Markdown
    </label>
  )
}

export function NoteInput({ node, ...props }: { node: MindNode } & Omit<ComponentProps<'textarea'>, 'value' | 'onChange'>) {
  return (
    <textarea
      className="field"
      aria-label="笔记内容"
      data-prose
      dir="auto"
      placeholder={node.notesFmt === 'md' ? '## 标题、- 列表、`代码`、$x^2$ …' : '记录详情、背景信息或链接…'}
      {...props}
      value={node.notes ?? ''}
      onChange={(e) => {
        const text = e.target.value
        commit((d) => {
          if (d.nodes[node.id]) d.nodes[node.id].notes = text || undefined
        }, { coalesce: `notes:${node.id}` })
      }}
    />
  )
}

export function NoteBody({ text, markdown }: { text: string; markdown: boolean }) {
  if (!text.trim()) return <p className="text-[13px] text-muted">暂无笔记</p>
  if (markdown) return <NotesView md={text} />
  return <p className="whitespace-pre-wrap text-[13px] leading-relaxed [overflow-wrap:anywhere]" dir="auto">{text}</p>
}
