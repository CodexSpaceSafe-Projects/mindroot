import { useEffect, useState } from 'react'
import type { PluginContext } from '../../types'
import { chat, parseAiJson, parseText } from './client'
import { AI_DEFAULTS, AI_PRESETS, sameAiConfig, type AiConfig, type AiKind } from './config'
import { loadAiProfile, saveAiConfig, saveAiKey } from './profile'

export function AiSettings({ ctx }: { ctx: PluginContext }) {
  const [cfg, setCfg] = useState<AiConfig>(AI_DEFAULTS)
  const [saved, setSaved] = useState<AiConfig | null>(null)
  const [hasKey, setHasKey] = useState(false)
  const [keyInput, setKeyInput] = useState('')
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    void loadAiProfile(ctx).then(({ config, key }) => {
      if (!alive) return
      setSaved(config)
      setCfg(config)
      setHasKey(!!key)
    }, (error: unknown) => {
      if (alive) setStatus({ ok: false, text: error instanceof Error ? error.message : String(error) })
    })
    return () => { alive = false }
  }, [ctx])

  const edit = (next: AiConfig) => {
    if (next.baseUrl !== cfg.baseUrl || next.kind !== cfg.kind) setKeyInput('')
    setCfg(next)
    setStatus(null)
  }
  const preset = AI_PRESETS.find((p) => p.kind === cfg.kind && p.baseUrl === cfg.baseUrl)?.id ?? 'custom'
  const dirty = !!saved && !sameAiConfig(cfg, saved)

  const perform = async (operation: () => Promise<string>) => {
    setBusy(true)
    setStatus(null)
    try {
      setStatus({ ok: true, text: await operation() })
    } catch (error) {
      setStatus({ ok: false, text: error instanceof Error ? error.message : String(error) })
    } finally {
      setBusy(false)
    }
  }

  const save = () => perform(async () => {
    const { config, key } = await saveAiConfig(ctx, cfg)
    setSaved(config)
    setCfg(config)
    setHasKey(!!key)
    return key ? 'AI 服务设置已保存。' : 'AI 服务设置已保存。请为此地址保存 API 密钥。'
  })

  const saveKey = (key: string | null) => perform(async () => {
    if (!saved || dirty) throw new Error('请先保存 AI 服务设置。')
    const profile = await saveAiKey(ctx, saved, key)
    setKeyInput('')
    setHasKey(!!profile.key)
    if (!profile.key) return '已移除密钥。'
    return ctx.isDesktop ? '密钥已单独保存在本机，不会写入思维导图。' : '网页端仅在当前标签页中保留密钥。'
  })

  const test = () => perform(async () => {
    const { config, key } = await loadAiProfile(ctx)
    if (dirty || !saved || !sameAiConfig(config, saved)) throw new Error('请先保存最新的 AI 服务设置。')
    const answer = await chat(config, key ?? '', [{ role: 'user', content: '请仅回复以下 JSON： {"text":"ok"}' }])
    return parseText(parseAiJson(answer)) ? '连接成功，模型已响应。' : '连接成功，但模型未按 JSON 格式回复。请尝试功能更强的模型。'
  })

  if (!saved) return status ? <p role="alert">{status.text}</p> : <p role="status">正在加载 AI 设置…</p>

  return (
    <div className="space-y-4">
      <p className="text-[13px] text-muted">
        选择任意支持 OpenAI 或 Anthropic 格式的服务。执行 AI 命令时，仅发送选中的分支（最多 200 个节点）和其祖先节点的标题。密钥保存在本机。
      </p>
      <label className="block text-[12.5px]">
        <span className="mb-1 block text-muted">服务</span>
        <select className="field" aria-label="AI 服务" disabled={busy} value={preset} onChange={(e) => {
          const p = AI_PRESETS.find((x) => x.id === e.target.value)
          if (p) edit({ ...cfg, kind: p.kind, baseUrl: p.baseUrl, model: p.model })
        }}>
          {AI_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          <option value="custom">自定义地址（例如 9router 或本地服务器）</option>
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-[12.5px]">
          <span className="mb-1 block text-muted">格式</span>
          <select className="field" aria-label="API 格式" disabled={busy} value={cfg.kind} onChange={(e) => edit({ ...cfg, kind: e.target.value as AiKind })}>
            <option value="openai">兼容 OpenAI</option>
            <option value="anthropic">兼容 Anthropic</option>
          </select>
        </label>
        <label className="block text-[12.5px]">
          <span className="mb-1 block text-muted">模型</span>
          <input className="field" aria-label="模型" disabled={busy} value={cfg.model} spellCheck={false} onChange={(e) => edit({ ...cfg, model: e.target.value })} />
        </label>
      </div>
      <label className="block text-[12.5px]">
        <span className="mb-1 block text-muted">API 地址</span>
        <input className="field" aria-label="API 地址" disabled={busy} value={cfg.baseUrl} spellCheck={false} onChange={(e) => edit({ ...cfg, baseUrl: e.target.value })} />
      </label>
      <button className="btn bordered" onClick={() => void save()} disabled={busy || !dirty}>保存服务设置</button>
      <div className="text-[12.5px]">
        <span className="mb-1 block text-muted">API 密钥 {hasKey && !dirty && <b className="text-ink">· 已保存</b>}</span>
        <div className="flex gap-2">
          <input className="field" type="password" aria-label="API 密钥" autoComplete="off" disabled={busy || dirty} placeholder={hasKey && !dirty ? '••••••••（已保存，输入新密钥以替换）' : '粘贴密钥'} value={keyInput} onChange={(e) => setKeyInput(e.target.value)} />
          <button className="btn bordered" onClick={() => void saveKey(keyInput)} disabled={busy || dirty || !keyInput.trim()}>保存密钥</button>
          {hasKey && !dirty && <button className="btn" disabled={busy} onClick={() => void saveKey(null)}>移除</button>}
        </div>
      </div>
      <div className="flex items-center gap-3">
        <button className="btn bordered" onClick={() => void test()} disabled={busy || dirty || !hasKey}>测试连接</button>
        {status && <span role="status" className="text-[12.5px]" style={{ color: status.ok ? undefined : 'var(--danger)' }}>{status.text}</span>}
      </div>
    </div>
  )
}
