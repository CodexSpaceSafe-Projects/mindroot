import type { PluginContext } from '../../types'
import { AI_DEFAULTS, aiBaseUrl, aiEndpoint, sameAiConfig, type AiConfig } from './config'

const LEGACY_KEY = 'apikey'
const BOUND_KEY = 'apikey-bound'

interface Credential {
  endpoint: string
  key: string
}

export interface AiProfile {
  config: AiConfig
  key: string | null
}

type SavedAiConfig = AiConfig & { legacyEndpoint?: string | null }

let operations = Promise.resolve()

function serial<T>(work: () => Promise<T>): Promise<T> {
  const next = operations.then(work)
  operations = next.then(() => undefined, () => undefined)
  return next
}

function endpointOf(config: AiConfig): string | null {
  try {
    return aiEndpoint(config)
  } catch {
    return null
  }
}

async function readCredential(ctx: PluginContext, endpoint: string | null, legacyEndpoint: string | null): Promise<string | null> {
  const raw = await ctx.secrets!.get(BOUND_KEY)
  if (raw !== null) {
    try {
      const saved: Partial<Credential> | null = JSON.parse(raw)
      return endpoint && saved?.endpoint === endpoint && typeof saved.key === 'string' ? saved.key : null
    } catch {
      return null
    }
  }

  if (!endpoint || endpoint !== legacyEndpoint) return null
  const key = (await ctx.secrets!.get(LEGACY_KEY))?.trim()
  if (!key) return null

  await ctx.secrets!.set(BOUND_KEY, JSON.stringify({ endpoint, key }))
  await ctx.secrets!.remove(LEGACY_KEY)
  return key
}

async function readConfig(ctx: PluginContext) {
  const { legacyEndpoint, ...config } = await ctx.settings.get<SavedAiConfig>(AI_DEFAULTS)
  const endpoint = endpointOf(config)
  return { config, endpoint, legacyEndpoint: legacyEndpoint === undefined ? endpoint : legacyEndpoint }
}

export function loadAiProfile(ctx: PluginContext): Promise<AiProfile> {
  return serial(async () => {
    const { config, endpoint, legacyEndpoint } = await readConfig(ctx)
    return { config, key: await readCredential(ctx, endpoint, legacyEndpoint) }
  })
}

export function saveAiConfig(ctx: PluginContext, draft: AiConfig): Promise<AiProfile> {
  return serial(async () => {
    const config = { ...draft, baseUrl: aiBaseUrl(draft.baseUrl), model: draft.model.trim() }
    const endpoint = aiEndpoint(config)
    if (!config.model) throw new Error('请输入模型名称。')

    const { legacyEndpoint } = await readConfig(ctx)
    const key = await readCredential(ctx, endpoint, legacyEndpoint)
    // Browser tabs share settings but may still hold different legacy keys in sessionStorage.
    await ctx.settings.set({ ...config, legacyEndpoint })
    return { config, key }
  })
}

export function saveAiKey(ctx: PluginContext, expected: AiConfig, value: string | null): Promise<AiProfile> {
  return serial(async () => {
    const { config } = await readConfig(ctx)
    if (!sameAiConfig(config, expected)) throw new Error('AI 服务设置已更改，请重新打开设置。')
    const endpoint = aiEndpoint(config)
    const key = value?.trim() || null
    if (key) await ctx.secrets!.set(BOUND_KEY, JSON.stringify({ endpoint, key }))
    await ctx.secrets!.remove(LEGACY_KEY)
    if (!key) await ctx.secrets!.remove(BOUND_KEY)
    return { config, key }
  })
}
