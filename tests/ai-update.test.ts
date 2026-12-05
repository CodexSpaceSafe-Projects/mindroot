import { describe, expect, it } from 'vitest'
import { addChild, addFloat, addRelation, createDoc, moveNode } from '../src/core/tree'
import { MAX_IDEAS } from '../src/plugins/builtin/ai/prompts'
import {
  applyUpdatePlan, captureUpdateScope, parseUpdatePlan, updateMessages, updateSelectionError,
  type UpdatePlan,
} from '../src/plugins/builtin/ai/update'
import { closeDoc, commit, openDoc, undo, useDoc } from '../src/state/doc'

function fixture() {
  const doc = createDoc('发布计划')
  const branch = addChild(doc, doc.root, '本周安排')
  const change = addChild(doc, branch, '星期二发布')
  const obsolete = addChild(doc, branch, '上次计划')
  const desc = addChild(doc, obsolete, '旧附件')
  const other = addChild(doc, doc.root, '团队信息')
  const floating = addFloat(doc, 20, 40, '灵感便签')
  return { doc, branch, change, obsolete, desc, other, floating }
}

const edit = (id: string, text = '星期四发布') => ({ type: 'update', id, text, reason: '调整日期' })
const create = (parentId: string, text = '先完成回归测试') => ({ type: 'create', parentId, text, reason: '补充任务' })
const remove = (id: string) => ({ type: 'delete', id, reason: '原计划明确取消' })
const all = (plan: UpdatePlan) => new Set(plan.changes.map((change) => change.key))
const answer = (...operations: object[]) => JSON.stringify({ operations })

describe('AI update planning', () => {
  it('sends only the full selected scope with minimal stable fields', () => {
    const { doc, branch, change, other, floating } = fixture()
    doc.nodes[change].notes = '此备注留在本机'
    doc.nodes[change].collapsed = true
    const snapshot = captureUpdateScope(doc, { kind: 'branch', rootId: branch })
    const messages = updateMessages(snapshot, '改到星期四')
    const context = JSON.parse(messages[1].content)
    expect(context.instruction).toBe('改到星期四')
    expect(context.nodes[0]).toEqual({ id: branch, parentId: null, text: '本周安排' })
    expect(context.nodes).toContainEqual({ id: change, parentId: branch, text: '星期二发布' })
    expect(messages[0].content).toContain('明确取消或取代')
    expect(messages[1].content).not.toContain('此备注留在本机')
    expect(context.nodes.map((n: { id: string }) => n.id)).not.toContain(other)
    expect(captureUpdateScope(doc, { kind: 'map', rootId: doc.root }).nodes.map((n) => n.id)).toContain(floating)
  })

  it('reports oversized scopes without offering a truncated delete plan', () => {
    const doc = createDoc()
    for (let i = 0; i < MAX_IDEAS; i++) addChild(doc, doc.root, String(i))
    expect(() => captureUpdateScope(doc, { kind: 'map', rootId: doc.root })).toThrow(/超过/)
    expect(() => captureUpdateScope(doc, { kind: 'branch', rootId: doc.root })).toThrow(/超过/)
  })

  it('rejects out-of-scope ids, central-node deletion, redundant edits and unknown fields', () => {
    const { doc, branch, change, other } = fixture()
    const snapshot = captureUpdateScope(doc, { kind: 'branch', rootId: branch })
    for (const result of [answer(edit(other)), answer(create(other)), answer(remove(doc.root)),
      answer(edit(change), edit(change, '改到星期五')), answer({ ...create(branch), id: 'suggested' }),
      answer({ ...edit(change), reason: '' }), answer({ type: 'move', id: change, parentId: branch, reason: '错误操作' }),
    ]) expect(() => parseUpdatePlan(snapshot, result)).toThrow(/无效/)
    const whole = captureUpdateScope(doc, { kind: 'map', rootId: doc.root })
    expect(() => parseUpdatePlan(whole, answer(remove(doc.root)))).toThrow(/无效/)
    expect(parseUpdatePlan(snapshot, answer()).changes).toEqual([])
    expect(parseUpdatePlan(snapshot, answer(edit(change, doc.nodes[change].text))).changes).toEqual([])
    expect(doc.nodes[change].text).toBe('星期二发布')
  })

  it('shows the whole subtree when the selected branch itself is canceled', () => {
    const { doc, branch, change, obsolete, desc, other } = fixture()
    const snapshot = captureUpdateScope(doc, { kind: 'branch', rootId: branch })
    expect(updateMessages(snapshot, '取消本周安排')[0].content).toContain('明确取消整个分支')
    const plan = parseUpdatePlan(snapshot, answer(remove(branch)))
    expect(plan.changes[0]).toMatchObject({ kind: 'delete', id: branch, affected: [{ id: branch }, { id: change }, { id: obsolete }, { id: desc }] })
    applyUpdatePlan(doc, plan, all(plan))
    expect(doc.nodes[branch]).toBeUndefined()
    expect(doc.nodes[desc]).toBeUndefined()
    expect(doc.nodes[doc.root].children).toEqual([other])
  })

  it('checks only selected changes for delete overlaps', () => {
    const { doc, branch, obsolete, desc, change } = fixture()
    const snapshot = captureUpdateScope(doc, { kind: 'branch', rootId: branch })
    const plan = parseUpdatePlan(snapshot, answer(remove(obsolete), edit(desc), create(desc), edit(change)))
    const deletion = plan.changes[0]
    expect(deletion).toMatchObject({ kind: 'delete', id: obsolete, affected: [{ id: obsolete }, { id: desc }] })
    expect(updateSelectionError(plan.changes)).toMatch(/冲突/)
    expect(() => applyUpdatePlan(doc, plan, all(plan))).toThrow(/冲突/)
    expect(doc.nodes[desc].text).toBe('旧附件')

    applyUpdatePlan(doc, plan, new Set(plan.changes.slice(1).map((c) => c.key)))
    expect(doc.nodes[desc].text).toBe('星期四发布')
    expect(doc.nodes[desc].children.map((id) => doc.nodes[id].text)).toEqual(['先完成回归测试'])
    expect(doc.nodes[change].text).toBe('星期四发布')
  })

  it('rejects stale affected nodes or scope movement before mutating anything', () => {
    const { doc, branch, obsolete, change, other } = fixture()
    const snapshot = captureUpdateScope(doc, { kind: 'branch', rootId: branch })
    const plan = parseUpdatePlan(snapshot, answer(edit(change), remove(obsolete)))
    addChild(doc, obsolete, '后来新增，不应删除')
    expect(() => applyUpdatePlan(doc, plan, all(plan))).toThrow(/重新分析/)
    expect(doc.nodes[change].text).toBe('星期二发布')

    const second = parseUpdatePlan(captureUpdateScope(doc, { kind: 'branch', rootId: branch }), answer(edit(change)))
    moveNode(doc, change, other)
    expect(() => applyUpdatePlan(doc, second, all(second))).toThrow(/重新分析/)
    expect(doc.nodes[change].text).toBe('星期二发布')
  })

  it('does not delete newer notes or links', () => {
    const { doc, branch, obsolete, desc, other } = fixture()
    const plan = () => parseUpdatePlan(captureUpdateScope(doc, { kind: 'branch', rootId: branch }), answer(remove(obsolete)))
    const first = plan()
    doc.nodes[desc].notes = '分析后新增'
    expect(() => applyUpdatePlan(doc, first, all(first))).toThrow(/重新分析/)

    const second = plan()
    addRelation(doc, desc, other)
    expect(() => applyUpdatePlan(doc, second, all(second))).toThrow(/重新分析/)
    expect(doc.nodes[desc].notes).toBe('分析后新增')
  })

  it('uses one undo step and preserves unaffected edits and attachment references', () => {
    const { doc, branch, change, obsolete, desc, other } = fixture()
    const attachment = { id: 'file', name: '任务.txt', asset: 'a'.repeat(64) + '.txt', mime: 'text/plain', size: 5 }
    doc.nodes[desc].attachments = [attachment]
    const plan = parseUpdatePlan(captureUpdateScope(doc, { kind: 'branch', rootId: branch }), answer(edit(change), remove(obsolete), create(branch)))
    doc.nodes[other].text = '分析期间编辑的团队信息'
    openDoc(doc)
    try {
      expect(commit((draft) => applyUpdatePlan(draft, plan, all(plan)))).toBe(true)
      const updated = useDoc.getState().doc!
      expect(updated.nodes[desc]).toBeUndefined()
      expect(updated.nodes[change].text).toBe('星期四发布')
      expect(updated.nodes[other].text).toBe('分析期间编辑的团队信息')
      const created = updated.nodes[branch].children.find((id) => id !== change)!
      expect(updated.nodes[created]).toMatchObject({ parentId: branch, text: '先完成回归测试' })
      expect(useDoc.getState().past).toHaveLength(1)
      undo()
      const restored = useDoc.getState().doc!
      expect(restored.nodes[desc].attachments).toEqual([attachment])
      expect(restored.nodes[created]).toBeUndefined()
      expect(restored.nodes[change].text).toBe('星期二发布')
      expect(restored.nodes[other].text).toBe('分析期间编辑的团队信息')
    } finally {
      closeDoc()
    }
  })
})
