import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type Ref } from 'react'
import { ChevronDown, Sparkles } from 'lucide-react'
import { PLACEHOLDER } from '../core/measure'
import { useRegistry } from '../plugins/host'
import { primary, useDoc } from '../state/doc'
import { aiMenuShortcut, aiUpdateMapCommandId, getAiCommands } from './aiActions'
import type { Command } from './commands'

export interface AiMenuHandle {
  open(): boolean
}

export function AiMenu({ ref }: { ref: Ref<AiMenuHandle> }) {
  const registered = useRegistry((s) => s.commands)
  const selectedNode = useDoc((s) => s.doc?.nodes[primary(s) ?? ''])
  const commands = getAiCommands(registered)
  const nodeCommands = commands.filter((command) => command.id !== aiUpdateMapCommandId)
  const updateMap = commands.find((command) => command.id === aiUpdateMapCommandId)
  const [opening, setOpening] = useState<'first' | 'last' | null>(null)
  const open = !!opening && commands.length > 0
  const menuId = useId()
  const selectionId = useId()
  const wrapper = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  useImperativeHandle(ref, () => ({
    open() {
      if (!commands.length) return false
      setOpening('first')
      return true
    },
  }), [commands.length])

  useLayoutEffect(() => {
    if (!open || !menu.current) return
    const items = menu.current.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
    ;(items[opening === 'last' ? items.length - 1 : 0] ?? menu.current).focus({ preventScroll: true })
  }, [open, opening])

  useEffect(() => {
    if (!open) return
    const dismiss = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpening(null)
    }
    window.addEventListener('pointerdown', dismiss)
    return () => window.removeEventListener('pointerdown', dismiss)
  }, [open])

  if (!commands.length) return null

  function closeAndRestoreFocus() {
    setOpening(null)
    trigger.current?.focus({ preventScroll: true })
  }

  function onMenuKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    e.stopPropagation()
    switch (e.key) {
      case 'Escape':
        e.preventDefault()
        closeAndRestoreFocus()
        return
      case 'Tab':
        closeAndRestoreFocus()
        return
      case 'ArrowDown': case 'ArrowUp': case 'Home': case 'End': {
        e.preventDefault()
        const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
        if (!items.length) return
        const index = items.indexOf(document.activeElement as HTMLButtonElement)
        const next = e.key === 'Home' ? 0 : e.key === 'End' || (e.key === 'ArrowUp' && index < 0) ? items.length - 1
          : (index + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
        items[next].focus()
      }
    }
  }

  const item = (command: Command, disabled = false) => (
    <button key={command.id} type="button" role="menuitem" tabIndex={-1} disabled={disabled}
      className="w-full rounded-md px-2.5 py-1.5 text-left text-[13px] hover:bg-hover focus:bg-hover disabled:text-muted disabled:hover:bg-transparent"
      onClick={() => { closeAndRestoreFocus(); command.run() }}>
      {command.title}
    </button>
  )

  const nodeName = selectedNode && (selectedNode.text.replace(/\s+/g, ' ').trim() || PLACEHOLDER)
  return (
    <div ref={wrapper} className="shrink-0 sm:relative" onBlur={(e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpening(null)
    }}>
      <button ref={trigger} type="button" className={`btn gap-1 px-1.5 md:px-2 ${open ? 'on' : ''}`}
        aria-label="AI" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
        aria-keyshortcuts={aiMenuShortcut} title={`打开 AI 菜单（${aiMenuShortcut}）`}
        onClick={() => setOpening(open ? null : 'first')}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229 || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
          e.preventDefault()
          e.stopPropagation()
          setOpening(e.key === 'ArrowUp' ? 'last' : 'first')
        }}>
        <Sparkles size={15} className="hidden md:block" />
        <span>AI</span>
        <ChevronDown size={12} className="hidden text-muted md:block" />
      </button>
      {open && (
        <div ref={menu} id={menuId} role="menu" aria-label="AI" tabIndex={-1}
          className="glass rise absolute left-2 right-2 top-10 z-30 rounded-xl p-1.5 sm:left-auto sm:right-0 sm:w-64"
          style={{ background: 'var(--panel-solid)' }} onKeyDown={onMenuKeyDown}>
          {updateMap && item(updateMap)}
          {updateMap && nodeCommands.length > 0 && <div role="separator" className="my-1 border-t border-line" />}
          {nodeCommands.length > 0 && (
            <div role="group" aria-labelledby={selectionId}>
              <div id={selectionId} className="truncate px-2.5 py-1.5 text-[12px] font-medium text-muted" title={nodeName}>
                {nodeName ? <>当前节点：<bdi>{nodeName}</bdi></> : '未选择节点'}
              </div>
              {nodeCommands.map((command) => item(command, !selectedNode))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
