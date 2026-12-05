export type AiKind = 'openai' | 'anthropic'

export interface AiConfig {
  kind: AiKind
  baseUrl: string
  model: string
  timeoutMs: number
}

const OPENROUTER = { kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' } as const

export const AI_DEFAULTS: AiConfig = { ...OPENROUTER, timeoutMs: 60_000 }

export const AI_PRESETS: { id: string; name: string; kind: AiKind; baseUrl: string; model: string }[] = [
  { id: 'openrouter', name: 'OpenRouter', ...OPENROUTER },
  { id: 'openai', name: 'OpenAI', kind: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { id: 'anthropic', name: 'Anthropic', kind: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-5-5' },
]

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

export function aiBaseUrl(input: string): string {
  const raw = typeof input === 'string' ? input.trim() : ''
  const authority = /^https?:\/\/([^/]+)/i.exec(raw)?.[1]
  if (!authority || authority.includes('@') || /[\s\\?#]/.test(raw)) {
    throw new Error('请输入有效的 API 地址，地址不能包含登录信息、查询参数或片段。')
  }
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error('请输入有效的 API 地址。')
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname))) {
    throw new Error('请使用 HTTPS API 地址。只有本机地址可以使用 HTTP。')
  }
  return url.origin + url.pathname.replace(/\/+$/, '')
}

export function aiEndpoint(config: AiConfig): string {
  const base = aiBaseUrl(config.baseUrl)
  if (config.kind === 'openai') return `${base}/chat/completions`
  if (config.kind === 'anthropic') return new URL(base).pathname.endsWith('/v1') ? `${base}/messages` : `${base}/v1/messages`
  throw new Error('请选择支持的 AI 服务格式。')
}

export function sameAiConfig(a: AiConfig, b: AiConfig): boolean {
  return a.kind === b.kind && a.baseUrl === b.baseUrl && a.model === b.model && a.timeoutMs === b.timeoutMs
}
