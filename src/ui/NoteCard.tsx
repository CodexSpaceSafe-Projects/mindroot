import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Maximize2, Minimize2, NotebookText, Plus, X } from 'lucide-react'
import { PLACEHOLDER } from '../core/measure'
import type { Box, MindNode } from '../core/types'
import { NoteBody, NoteFormat, NoteInput } from './NoteFields'
import { Modal } from './Overlays'

export interface NoteArea {
  left: number
  right: number
  top: number
  bottom: number
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max))

export function AddNoteButton({ anchor, area, onClick }: { anchor: Box; area: NoteArea; onClick: () => void }) {
  if (anchor.x + anchor.w <= area.left || anchor.x >= area.right || anchor.y + anchor.h <= area.top || anchor.y >= area.bottom) return null
  const top = anchor.y - 36 >= area.top ? anchor.y - 36 : anchor.y + anchor.h + 7
  return (
    <button type="button" className="btn bordered absolute z-[21] h-7 w-20 bg-solid text-[12px] text-accent shadow-sm"
      aria-label="添加笔记" aria-haspopup="dialog"
      style={{ left: clamp(anchor.x, area.left, area.right - 80), top: clamp(top, area.top, area.bottom - 28) }}
      onClick={onClick}>
      <Plus size={14} /> 笔记
    </button>
  )
}

function cardPosition(anchor: Box, area: NoteArea, width: number, height: number) {
  const right = anchor.x + anchor.w + 12
  const left = anchor.x - width - 12
  if (right + width <= area.right && right >= area.left) return { left: right, top: clamp(anchor.y, area.top, area.bottom - height) }
  if (left >= area.left && left + width <= area.right) return { left, top: clamp(anchor.y, area.top, area.bottom - height) }
  const below = anchor.y + anchor.h + 10
  const above = anchor.y - height - 10
  const top = below + height <= area.bottom || above < area.top ? below : above
  return { left: clamp(anchor.x, area.left, area.right - width), top: clamp(top, area.top, area.bottom - height) }
}

export function NoteCard({ node, anchor, area, canvas, onClose }: {
  node: MindNode
  anchor: Box
  area: NoteArea
  canvas: RefObject<HTMLDivElement | null>
  onClose: () => void
}) {
  const [editing, setEditing] = useState(() => !node.notes?.trim())
  const [expanded, setExpanded] = useState(false)
  const [height, setHeight] = useState(0)
  const card = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const opener = useRef(document.activeElement)

  useLayoutEffect(() => {
    const el = card.current
    if (expanded || !el) return
    const measure = () => setHeight(el.offsetHeight)
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [expanded])

  useLayoutEffect(() => {
    if (editing) field.current?.focus({ preventScroll: true })
    else if (!expanded) card.current?.focus({ preventScroll: true })
  }, [editing, expanded])

  useEffect(() => {
    if (expanded) return
    const dismiss = (e: PointerEvent) => {
      if (!card.current?.contains(e.target as Node)) onClose()
    }
    window.addEventListener('pointerdown', dismiss, true)
    return () => window.removeEventListener('pointerdown', dismiss, true)
  }, [expanded, onClose])

  const close = () => {
    onClose()
    requestAnimationFrame(() => {
      const target = opener.current
      if (target instanceof HTMLElement && target.isConnected && target !== document.body) target.focus({ preventScroll: true })
      else canvas.current?.focus({ preventScroll: true })
    })
  }

  const title = node.text.replace(/\s+/g, ' ').trim() || PLACEHOLDER
  const label = `“${title}”的笔记`
  const boundsHeight = Math.min(380, Math.max(160, area.bottom - area.top))
  const width = Math.min(356, area.right - area.left)
  const contents = (
    <>
      <div className="flex shrink-0 items-center gap-1 border-b border-line py-2 pl-3 pr-2">
        <NotebookText size={16} className="mr-1 shrink-0 text-accent" aria-hidden="true" />
        <h2 className="min-w-0 flex-1 truncate text-[13px] font-semibold" title={title} dir="auto">{title}</h2>
        <button type="button" className="btn px-2" aria-label={editing ? '完成编辑' : '编辑笔记'} onClick={() => setEditing(!editing)}>
          {editing ? '完成' : '编辑'}
        </button>
        <button type="button" className="btn icon" aria-label={expanded ? '收起笔记' : '展开笔记'}
          title={expanded ? '收起笔记' : '展开笔记'} onClick={() => setExpanded(!expanded)}>
          {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
        <button type="button" className="btn icon" aria-label="关闭笔记" title="关闭笔记（Esc）" onClick={close}><X size={16} /></button>
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-3 py-3 sm:px-4"
        onCopy={(e) => e.stopPropagation()} onCut={(e) => e.stopPropagation()} onPaste={(e) => e.stopPropagation()}>
        {editing ? (
          <NoteInput ref={field} node={node} data-autofocus
            rows={expanded ? 15 : 5}
            className="field block h-auto resize-y leading-relaxed"
            style={{ minHeight: expanded ? 220 : 100 }} />
        ) : <NoteBody text={node.notes ?? ''} markdown={node.notesFmt === 'md'} />}
      </div>
      {editing && (
        <div className="flex shrink-0 justify-end border-t border-line px-3 py-2">
          <NoteFormat node={node} />
        </div>
      )}
    </>
  )

  if (expanded) {
    return (
      <Modal label={label} width={720} top="max(64px, 8vh)" onClose={close}>
        <div className="flex max-h-[min(630px,calc(100dvh-88px))] flex-col">{contents}</div>
      </Modal>
    )
  }
  return (
    <div ref={card} role="dialog" aria-label={label} tabIndex={-1}
      className="glass absolute z-[35] flex flex-col overflow-hidden rounded-xl outline-none"
      style={{ ...cardPosition(anchor, area, width, height), width, maxHeight: boundsHeight, background: 'var(--panel-solid)' }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key !== 'Escape' || e.nativeEvent.isComposing || e.keyCode === 229) return
        e.preventDefault()
        close()
      }}>
      {contents}
    </div>
  )
}
