import { useEffect, useState } from 'react'
import { PLACEHOLDER } from '../core/measure'
import { useDoc } from '../state/doc'

/** Example screen reader announcement when the selection moves or a branch folds: “子节点，第 3 层，已展开，包含 2 个子节点”。 */
function describe(s = useDoc.getState()): string {
  const id = s.selection[s.selection.length - 1]
  const n = id && s.doc?.nodes[id]
  if (!n) return ''
  const level = (s.layout?.depth[id] ?? 0) + 1
  const kids = n.children.length
  const state = kids ? (n.collapsed ? `，已折叠，隐藏了 ${kids} 个子节点` : `，已展开，包含 ${kids} 个子节点`) : ''
  return `${n.text.replace(/\s+/g, ' ').trim() || PLACEHOLDER}，第 ${level} 层${state}`
}

export function A11yLive() {
  const [msg, setMsg] = useState('')
  useEffect(() => {
    setMsg(describe())
    return useDoc.subscribe((s, prev) => {
      const id = s.selection[s.selection.length - 1]
      const pid = prev.selection[prev.selection.length - 1]
      // only when the selected idea changes or it folds or unfolds: typing in it does not repeat the message
      if (id !== pid || (id && s.doc?.nodes[id]?.collapsed !== prev.doc?.nodes[id]?.collapsed)) setMsg(describe(s))
    })
  }, [])
  return <div className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="a11y-live">{msg}</div>
}
