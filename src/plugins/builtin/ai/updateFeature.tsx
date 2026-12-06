import { useEffect } from 'react'
import { create } from 'zustand'
import { plainTitle } from '../../../core/tree'
import type { PluginContext } from '../../types'
import { beginActivity, shortModel, workingMaps } from './activity'
import { chat, MAP_MAX_TOKENS } from './client'
import { aiEndpoint, sameAiConfig } from './config'
import { loadAiProfile } from './profile'
import { applyUpdatePlan, captureUpdateScope, parseUpdatePlan, updateMessages } from './update'
import { UpdateMapDialog, type UpdateMapDialogProps } from './UpdateMapDialog'

interface UpdateSession {
  mapId: string
  props: Omit<UpdateMapDialogProps, 'onClose'>
}

const useUpdateSession = create<{ session: UpdateSession | null }>(() => ({ session: null }))

export function closeUpdateMap() {
  useUpdateSession.setState({ session: null })
}

function currentMap(ctx: PluginContext, mapId: string) {
  const doc = ctx.docs.current()
  if (!doc || doc.meta.id !== mapId) throw new Error('当前打开的导图已更改。')
  return doc
}

export async function openUpdateMap(ctx: PluginContext) {
  const doc = ctx.docs.current()
  if (!doc) return
  const mapId = doc.meta.id
  if (useUpdateSession.getState().session?.mapId === mapId) return
  const selected = ctx.docs.selection()
  const node = selected.length === 1 && selected[0] !== doc.root ? doc.nodes[selected[0]] : undefined
  const branch = node ? { id: node.id, text: node.text } : null

  try {
    const { config } = await loadAiProfile(ctx)
    const endpoint = aiEndpoint(config)
    if (ctx.docs.openId() !== mapId || useUpdateSession.getState().session?.mapId === mapId) return

    const props: UpdateSession['props'] = {
      mapTitle: plainTitle(doc),
      branch,
      model: config.model,
      endpoint,
      async onAnalyze(scope, text, includeNotes, signal) {
        const doc = currentMap(ctx, mapId)
        const rootId = scope === 'branch' ? branch?.id : doc.root
        if (!rootId) throw new Error('请选择有效的分支。')
        const snapshot = captureUpdateScope(doc, { kind: scope, rootId }, includeNotes)
        const messages = updateMessages(snapshot, text)
        const current = await loadAiProfile(ctx)
        if (signal.aborted) throw new DOMException('已取消', 'AbortError')
        currentMap(ctx, mapId)
        if (!sameAiConfig(current.config, config)) throw new Error('AI 服务设置已更改，请重新打开更新窗口。')
        if (!current.key) throw new Error('请先在「设置 → AI 助手」中添加 API 密钥。')
        if (workingMaps.has(mapId)) throw new Error('AI 正在处理此思维导图，请稍后重试。')

        const activity = beginActivity('正在分析导图变更', `正在请求 ${shortModel(config.model)}`)
        workingMaps.add(mapId)
        try {
          const answer = await chat(config, current.key, messages, { maxTokens: MAP_MAX_TOKENS, signal })
          activity.step('正在读取变更建议')
          return parseUpdatePlan(snapshot, answer)
        } finally {
          workingMaps.delete(mapId)
          activity.end()
        }
      },
      onApply(plan, checkedKeys) {
        currentMap(ctx, mapId)
        const changed = ctx.docs.edit('AI：更新导图', (draft) => applyUpdatePlan(draft, plan, checkedKeys))
        if (!changed) throw new Error('所选变更已无法应用。')
        ctx.ui.toast(`已应用 ${checkedKeys.size} 项变更，可一次撤销。`, 'success')
      },
    }
    useUpdateSession.setState({ session: { mapId, props } })
  } catch (error) {
    ctx.ui.toast(error instanceof Error ? error.message : String(error), 'error')
  }
}

export function AiUpdateOverlay({ mapId }: { mapId: string }) {
  const session = useUpdateSession((state) => state.session)
  useEffect(() => () => {
    if (useUpdateSession.getState().session?.mapId === mapId) closeUpdateMap()
  }, [mapId])
  return session?.mapId === mapId ? <UpdateMapDialog {...session.props} onClose={closeUpdateMap} /> : null
}
