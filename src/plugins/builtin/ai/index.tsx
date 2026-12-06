import { Sparkles } from 'lucide-react'
import { addChild, setText } from '../../../core/tree'
import { normalizeTag } from '../../../core/tags'
import type { Plugin, PluginContext } from '../../types'
import { beginActivity, shortModel, workingMaps } from './activity'
import { AiSettings } from './AiSettings'
import { AiStatus } from './AiStatus'
import { chat, MAP_MAX_TOKENS, parseAiJson, parseItems, parseText, parseTree, type ChatMessage } from './client'
import { sameAiConfig } from './config'
import { loadAiProfile } from './profile'
import { expandMessages, gapsMessages, generateMessages, MAX_SOURCE_CHARS, rewriteMessages, summarizeMessages } from './prompts'
import { closeUpdateMap, openUpdateMap } from './updateFeature'

type Task = 'expand' | 'gaps' | 'summarize' | 'rewrite'

async function run(ctx: PluginContext, task: Task) {
  const doc = ctx.docs.current()
  const mapId = ctx.docs.openId()
  const sel = ctx.docs.selection()
  const id = sel[sel.length - 1]
  if (!doc || !mapId || !id || !doc.nodes[id]) {
    ctx.ui.toast('请先选择一个节点', 'info')
    return
  }
  const profile = await loadAiProfile(ctx).catch((error: unknown) => {
    ctx.ui.toast(error instanceof Error ? error.message : String(error), 'error')
    return null
  })
  if (!profile || ctx.docs.openId() !== mapId || !ctx.docs.current()?.nodes[id]) return
  const { config: cfg, key } = profile
  if (!key) {
    ctx.ui.toast('请先在「设置 → AI 助手」中添加 API 密钥', 'error')
    ctx.ui.openSettings()
    return
  }
  if (workingMaps.has(mapId)) return ctx.ui.toast('AI 正在处理此思维导图', 'info')
  const messages: ChatMessage[] = { expand: expandMessages, gaps: gapsMessages, summarize: summarizeMessages, rewrite: rewriteMessages }[task](doc, id)

  const name = (doc.nodes[id].text.replace(/\s+/g, ' ').trim() || '此节点').slice(0, 40)
  const activity = beginActivity(`${{ expand: '正在扩展', gaps: '正在查找缺漏', summarize: '正在总结', rewrite: '正在改写' }[task]}「${name}」`, `正在请求 ${shortModel(cfg.model)}`)
  workingMaps.add(mapId)
  try {
    const answer = await chat(cfg, key, messages)
    // the map may have changed or closed while the model was thinking
    const target = ctx.docs.current()?.nodes[id]
    if (ctx.docs.openId() !== mapId || !target) {
      ctx.ui.toast('AI 处理期间思维导图已更改，本次结果未应用', 'info')
      return
    }
    activity.step('正在读取回复')
    const json = parseAiJson(answer)
    if (task === 'expand' || task === 'gaps') {
      const items = parseItems(json)
      if (!items) return ctx.ui.toast('AI 未返回可用的列表，思维导图未更改。', 'error')
      ctx.docs.edit(task === 'expand' ? 'AI：扩展节点' : 'AI：查找缺漏', (d) => {
        for (const { text, notes } of items) {
          const nid = addChild(d, id, text)
          if (task === 'gaps') d.nodes[nid].tags = [normalizeTag('ai-gap')]
          if (notes) {
            d.nodes[nid].notes = notes
            d.nodes[nid].notesFmt = 'md'
          }
        }
      })
      ctx.ui.toast(`已添加 ${items.length} 个节点，可一次撤销。`, 'success')
    } else {
      const text = parseText(json)
      if (!text) return ctx.ui.toast('AI 未返回可用的内容，思维导图未更改。', 'error')
      if (task === 'summarize' && (target.notes !== doc.nodes[id].notes || target.notesFmt !== doc.nodes[id].notesFmt)) {
        return ctx.ui.toast('AI 处理期间笔记已修改，请重新总结。', 'info')
      }
      ctx.docs.edit(task === 'summarize' ? 'AI：总结分支' : 'AI：改写节点', (d) => {
        if (task === 'summarize') {
          d.nodes[id].notes = text
          d.nodes[id].notesFmt = 'md'
        } else setText(d, id, text)
      })
      ctx.ui.toast(task === 'summarize' ? '摘要已写入笔记。' : '已改写文本，可撤销以恢复原文。', 'success')
    }
  } catch (e) {
    ctx.ui.toast(e instanceof Error ? e.message : String(e), 'error')
  } finally {
    workingMaps.delete(mapId)
    activity.end()
  }
}

/** Ask for a topic or a text, then make a new map from the model's answer and open it. */
async function generate(ctx: PluginContext) {
  const { config: cfg, key } = await loadAiProfile(ctx)
  if (!key) {
    ctx.ui.toast('请先在「设置 → AI 助手」中添加 API 密钥', 'error')
    ctx.ui.openSettings()
    return
  }
  await ctx.ui.prompt({
    title: '用 AI 新建思维导图',
    body: `输入主题，或粘贴笔记、文章。内容将发送到你配置的 AI 服务（${cfg.model}），最多发送 ${MAX_SOURCE_CHARS.toLocaleString('zh-CN')} 个字符。`,
    placeholder: '例如：制定移动应用的发布计划',
    multiline: true,
    confirmLabel: '生成思维导图',
    submit: async (source, state) => {
      let answer: string
      state.status(`正在请求 ${shortModel(cfg.model)} 生成思维导图…`)
      try {
        if (state.cancelled()) return
        const current = await loadAiProfile(ctx)
        if (!sameAiConfig(current.config, cfg) || !current.key) return 'AI 服务设置已更改，请重新打开此窗口。'
        if (state.cancelled()) return
        answer = await chat(cfg, current.key, generateMessages(source), { maxTokens: MAP_MAX_TOKENS })
      } catch (e) {
        return e instanceof Error ? e.message : String(e)
      }
      if (state.cancelled()) return
      state.status('正在读取回复…')
      const map = parseTree(parseAiJson(answer))
      if (!map) return 'AI 未返回可用的思维导图。请重试或更换模型。'
      state.status(`正在创建思维导图（${map.count} 个节点）…`)
      await ctx.library.create(map.tree, { open: true })
      ctx.ui.toast(`AI 已创建包含 ${map.count} 个节点的思维导图`, 'success')
    },
  })
}

export const aiPlugin: Plugin = {
  manifest: {
    id: 'mindroot.ai',
    name: 'AI 助手',
    version: '1.1.0',
    description: '从文本生成或更新思维导图，也可以扩展节点、总结分支、查找缺漏和改写文字。支持自选兼容 OpenAI 或 Anthropic 的模型。',
  },
  activate(ctx) {
    const cmd = (id: Task, title: string) => ctx.commands.register({ id, title, group: 'AI', run: () => run(ctx, id) })
    cmd('expand', 'AI：扩展此节点')
    cmd('gaps', 'AI：查找此节点下的缺漏')
    cmd('summarize', 'AI：将此分支总结到笔记')
    cmd('rewrite', 'AI：改写此节点的文本')
    ctx.commands.register({ id: 'update-map', title: 'AI：更新导图', group: 'AI', run: () => openUpdateMap(ctx) })
    ctx.commands.register({ id: 'generate', title: 'AI：根据主题或文本新建思维导图', group: 'AI', run: () => generate(ctx) })
    ctx.newMap.register({ id: 'generate', title: '用 AI 生成', hint: '根据主题或粘贴的文本新建思维导图', icon: <Sparkles size={15} />, run: () => generate(ctx) })
    ctx.status.register({ id: 'working', order: 10, render: () => <AiStatus /> })
    ctx.settingsPanel.register({ title: 'AI 助手', render: () => <AiSettings ctx={ctx} /> })
  },
  deactivate: closeUpdateMap,
}
