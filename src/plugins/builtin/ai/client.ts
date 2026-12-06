import { isTauri } from '../../../io/env'
import { AI_DEFAULTS, aiEndpoint, type AiConfig, type AiKind } from './config'

export type { AiConfig, AiKind } from './config'

/**
 * Talks to a language model over HTTP. Two wire formats cover most services:
 *  - `openai`: the Chat Completions format (OpenAI, OpenRouter, 9router, local servers, many others)
 *  - `anthropic`: the Messages format (Anthropic and compatible gateways)
 */
interface AiRequest {
  url: string
  method: 'POST'
  headers: Record<string, string>
  body: string
  timeoutMs: number
}

interface AiResponse { status: number; body: string }
type AiTransport = (request: AiRequest, signal?: AbortSignal) => Promise<AiResponse>

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

const MAX_TOKENS = 2048
/** A whole new map needs a longer answer than a list of ideas. */
export const MAP_MAX_TOKENS = 4096

export function buildRequest(cfg: AiConfig, key: string, messages: ChatMessage[], maxTokens = MAX_TOKENS): AiRequest {
  const url = aiEndpoint(cfg)
  if (cfg.kind === 'anthropic') {
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n')
    return {
      url,
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: cfg.model, max_tokens: maxTokens, stream: false, ...(system ? { system } : {}), messages: messages.filter((m) => m.role !== 'system') }),
      timeoutMs: cfg.timeoutMs,
    }
  }
  return {
    url,
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: cfg.model, messages, stream: false }),
    timeoutMs: cfg.timeoutMs,
  }
}

async function sendAiRequest(req: AiRequest, signal?: AbortSignal): Promise<AiResponse> {
  if (isTauri) {
    const { invoke } = await import('@tauri-apps/api/core')
    if (signal?.aborted) throw new DOMException('已取消', 'AbortError')
    return invoke<AiResponse>('net_request', { req })
  }

  const controller = new AbortController()
  const abort = () => controller.abort()
  signal?.addEventListener('abort', abort, { once: true })
  if (signal?.aborted) abort()
  const timeout = Number.isFinite(req.timeoutMs) ? Math.min(300_000, Math.max(100, req.timeoutMs)) : AI_DEFAULTS.timeoutMs
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const res = await fetch(req.url, {
      method: req.method,
      headers: req.headers,
      body: req.body,
      signal: controller.signal,
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    return { status: res.status, body: await res.text() }
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error(controller.signal.aborted ? 'AI 服务请求超时。' : '无法连接 AI 服务。请检查网络和 API 地址。', { cause: error })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

/** The text of the model's answer. Throws a readable error when there is none. */
export function parseResponse(kind: AiKind, body: string, redact = ''): string {
  let data: any
  try {
    data = JSON.parse(body)
  } catch {
    // some gateways stream the answer even when asked not to: server-sent events ("data: {...}" lines)
    if (/^\s*(event:|data:)/m.test(body)) return parseSse(kind, body)
    const safe = redact ? body.split(redact).join('…') : body
    const snippet = safe.replace(/\s+/g, ' ').trim().slice(0, 120)
    throw new Error(`无法解析 AI 服务的响应${snippet ? `：「${snippet}」` : '（响应为空）'}`)
  }
  let text = ''
  if (kind === 'anthropic') {
    text = (Array.isArray(data?.content) ? data.content : []).filter((b: any) => b?.type === 'text' && typeof b.text === 'string').map((b: any) => b.text).join('')
  } else {
    const c = data?.choices?.[0]?.message?.content
    text = typeof c === 'string' ? c : Array.isArray(c) ? c.map((p: any) => (typeof p?.text === 'string' ? p.text : '')).join('') : ''
  }
  if (!text.trim()) throw new Error('AI 服务返回了空响应')
  return text
}

/** The text of a streamed answer: the pieces from every `data:` line, joined. */
function parseSse(kind: AiKind, body: string): string {
  let text = ''
  for (const line of body.split('\n')) {
    const m = /^data:\s?(.*)$/.exec(line.trim())
    if (!m || m[1] === '[DONE]') continue
    try {
      const d = JSON.parse(m[1])
      if (kind === 'anthropic') text += d?.type === 'content_block_delta' && typeof d.delta?.text === 'string' ? d.delta.text : ''
      else {
        const c = d?.choices?.[0]
        const piece = c?.delta?.content ?? c?.message?.content
        text += typeof piece === 'string' ? piece : ''
      }
    } catch {
      /* a keep-alive or comment line */
    }
  }
  if (!text.trim()) throw new Error('AI 服务返回了空响应')
  return text
}

/** A short, key-free description of an error body. */
function errorDetail(body: string, key: string): string {
  let msg = ''
  try {
    const e = JSON.parse(body)?.error
    msg = typeof e === 'string' ? e : typeof e?.message === 'string' ? e.message : ''
  } catch {
    msg = ''
  }
  if (key) msg = msg.split(key).join('…')
  msg = msg.replace(/\s+/g, ' ').trim().slice(0, 200)
  return msg ? `：${msg}` : ''
}

export async function chat(cfg: AiConfig, key: string, messages: ChatMessage[], { maxTokens, signal, send = sendAiRequest }: { maxTokens?: number; signal?: AbortSignal; send?: AiTransport } = {}): Promise<string> {
  const token = key.trim()
  if (!token) throw new Error('请在「设置 → AI 助手」中添加 API 密钥')
  if (signal?.aborted) throw new DOMException('已取消', 'AbortError')
  const res = await send(buildRequest(cfg, token, messages, maxTokens), signal)
  if (signal?.aborted) throw new DOMException('已取消', 'AbortError')
  if (res.status < 200 || res.status >= 300) throw new Error(`AI 服务返回 HTTP ${res.status}${errorDetail(res.body, token)}`)
  return parseResponse(cfg.kind, res.body, token)
}

/** The first complete JSON object in a model's answer (it may be fenced or have words around it). */
export function parseAiJson(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{')
  if (start < 0) return null
  let depth = 0
  let inStr = false
  let esc = false
  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (inStr) {
      if (esc) esc = false
      else if (ch === '\\') esc = true
      else if (ch === '"') inStr = false
      continue
    }
    if (ch === '"') inStr = true
    else if (ch === '{') depth++
    else if (ch === '}' && --depth === 0) {
      try {
        const v = JSON.parse(text.slice(start, i + 1))
        return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
      } catch {
        return null
      }
    }
  }
  return null
}

/** Up to 12 distinct node titles, with optional notes. Also accepts older string-only replies. */
export function parseItems(obj: Record<string, unknown> | null): { text: string; notes?: string }[] | null {
  const raw = obj && Array.isArray(obj.items) ? obj.items : null
  if (!raw) return null
  const out: { text: string; notes?: string }[] = []
  for (const x of raw) {
    const title = typeof x === 'string' ? x : x?.text
    if (typeof title !== 'string') continue
    const text = title.trim().slice(0, 200)
    if (!text || out.some((item) => item.text === text)) continue
    const notes = typeof x?.notes === 'string' ? x.notes.trim().slice(0, 1_200) : ''
    out.push(notes ? { text, notes } : { text })
    if (out.length === 12) break
  }
  return out.length ? out : null
}

/** `text`: one string of up to 8,000 characters. Null when missing or empty. */
export function parseText(obj: Record<string, unknown> | null): string | null {
  const t = obj && typeof obj.text === 'string' ? obj.text.trim().slice(0, 8000) : ''
  return t || null
}

/** Limits for a map made by a model: the answer is never trusted to be small. */
export const MAX_MAP_IDEAS = 150
const MAX_MAP_DEPTH = 5
const MAX_MAP_CHILDREN = 12

export interface IdeaTree {
  text: string
  children: IdeaTree[]
}

/**
 * A whole map: `{ "title": "…", "children": [{ "text": "…", "children": [...] }] }`.
 * Texts are trimmed to 200 characters; empty and repeated ideas, and everything over the limits, are dropped.
 * Null when there is no title or no idea under it. `count` is the number of ideas, the central one included.
 */
export function parseTree(obj: Record<string, unknown> | null): { tree: IdeaTree; count: number } | null {
  const label = (o: any) => {
    const t = typeof o === 'string' ? o : typeof o?.text === 'string' ? o.text : typeof o?.title === 'string' ? o.title : ''
    return t.replace(/\s+/g, ' ').trim().slice(0, 200)
  }
  let count = 0
  const build = (o: any, depth: number): IdeaTree | null => {
    const text = label(o)
    if (!text || count >= MAX_MAP_IDEAS) return null
    count++
    const node: IdeaTree = { text, children: [] }
    const kids = depth < MAX_MAP_DEPTH && o && typeof o === 'object' && Array.isArray(o.children) ? o.children : []
    for (const k of kids) {
      if (node.children.length === MAX_MAP_CHILDREN) break
      if (node.children.some((c) => c.text === label(k))) continue
      const child = build(k, depth + 1)
      if (child) node.children.push(child)
    }
    return node
  }
  const tree = obj ? build(obj, 0) : null
  return tree && tree.children.length ? { tree, count } : null
}
