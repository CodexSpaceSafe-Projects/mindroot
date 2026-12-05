import { configure, Uint8ArrayReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js/lib/zip-core-custom.js'
import { Inflate } from 'pako'
import { buildOutlineDoc, type OutNode } from '../outline'
import { normalizeTag } from '../tags'
import type { MapDoc } from '../types'
import { childrenNamed, parseXml, safeLink } from './xml'

const text = (b: Uint8Array) => new TextDecoder().decode(b)

// Keep XMind import available in WebViews without native raw DEFLATE or WebAssembly compilation.
class RawInflateStream extends TransformStream<Uint8Array, Uint8Array> {
  static supportedFormats = ['deflate-raw']

  constructor() {
    const inflate = new Inflate({ raw: true })
    let completed = false
    inflate.onEnd = (status) => { completed = status === 0 }
    super({
      start(controller) {
        inflate.onData = (data) => controller.enqueue(data instanceof Uint8Array ? data : new Uint8Array(data))
      },
      transform(chunk) {
        if (!inflate.push(chunk)) throw new Error('ZIP 解压数据无效')
      },
      flush() {
        if (!completed) inflate.push(new Uint8Array(), true)
        if (!completed) throw new Error('ZIP 解压数据不完整')
      },
    })
  }
}

configure({ DecompressionStreamFallback: RawInflateStream })

/** Import an XMind file (`.xmind`, a zip). Reads the current JSON format and the older XML format; first sheet only. */
export async function fromXmind(bytes: Uint8Array): Promise<MapDoc> {
  const reader = new ZipReader(new Uint8ArrayReader(bytes), { useWebWorkers: false, useCompressionStream: false })
  let content: { name: string; bytes: Uint8Array } | undefined
  try {
    const entries = await reader.getEntries()
    const entry = entries.find((file) => !file.directory && file.filename === 'content.json')
      ?? entries.find((file) => !file.directory && file.filename === 'content.xml')
    if (entry && !entry.directory) {
      content = { name: entry.filename, bytes: await entry.getData(new Uint8ArrayWriter(), { checkSignature: true }) }
    }
  } catch {
    throw new Error('无法识别为 XMind 文件，ZIP 压缩包格式无效')
  } finally {
    await reader.close()
  }
  if (!content) throw new Error('无法识别为 XMind 文件，缺少 content.json 或 content.xml')
  const root = content.name === 'content.json' ? fromJson(text(content.bytes)) : fromXml(text(content.bytes))
  if (!root) throw new Error('此 XMind 文件的第一张工作表没有导图')
  return buildOutlineDoc([root], '导入的 XMind 导图').doc
}

interface JTopic {
  title?: unknown
  href?: unknown
  labels?: unknown
  notes?: { plain?: { content?: unknown } }
  children?: { attached?: JTopic[] }
}

function fromJson(src: string): OutNode | null {
  let sheets: { rootTopic?: JTopic }[]
  try {
    sheets = JSON.parse(src)
  } catch {
    throw new Error('此 XMind 文件已损坏，content.json 的 JSON 格式无效')
  }
  const top = Array.isArray(sheets) ? sheets.find((s) => s?.rootTopic)?.rootTopic : undefined
  if (!top) return null
  const convert = (t: JTopic): OutNode => {
    const notes = typeof t.notes?.plain?.content === 'string' ? t.notes.plain.content.trim() : ''
    const link = typeof t.href === 'string' ? safeLink(t.href) : undefined
    const tags = Array.isArray(t.labels) ? t.labels.filter((l): l is string => typeof l === 'string').map(normalizeTag).filter(Boolean) : []
    return {
      text: typeof t.title === 'string' ? t.title : '',
      ...(notes ? { notes } : {}),
      ...(link ? { link } : {}),
      ...(tags.length ? { tags } : {}),
      children: (t.children?.attached ?? []).map(convert),
    }
  }
  return convert(top)
}

function fromXml(src: string): OutNode | null {
  const dom = parseXml(src, 'XMind')
  const sheet = dom.getElementsByTagName('sheet')[0]
  const top = sheet ? childrenNamed(sheet, 'topic')[0] : undefined
  if (!top) return null
  const convert = (el: Element): OutNode => {
    const topics = childrenNamed(childrenNamed(el, 'children')[0] ?? el, 'topics').find((t) => t.getAttribute('type') === 'attached')
    const notes = childrenNamed(childrenNamed(el, 'notes')[0] ?? el, 'plain')[0]?.textContent?.trim() ?? ''
    return {
      text: childrenNamed(el, 'title')[0]?.textContent ?? '',
      ...(notes ? { notes } : {}),
      children: topics ? childrenNamed(topics, 'topic').map(convert) : [],
    }
  }
  return convert(top)
}
