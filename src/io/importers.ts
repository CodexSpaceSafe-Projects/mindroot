import { fromFreeMind } from '../core/import/freemind'
import { fromObsidianCanvas } from '../core/import/obsidian'
import { fromOpml } from '../core/import/opml'
import { importJson, importMarkdown } from '../core/outline'
import type { MapDoc } from '../core/types'

export const IMPORT_EXTENSIONS = ['.json', '.md', '.markdown', '.txt', '.mm', '.opml', '.xml', '.xmind', '.canvas']

export const IMPORT_ACCEPT = `${IMPORT_EXTENSIONS.join(',')},application/json`

const extOf = (name: string) => (/\.[^.]+$/.exec(name)?.[0] ?? '').toLowerCase()

/** Read any supported file into a new map (fresh map id). Throws an error with a readable message. */
export async function docFromFile(file: File): Promise<MapDoc> {
  const ext = extOf(file.name)
  const base = file.name.replace(/\.[^.]+$/, '').replace(/\.(mindroot|branchmint)$/, '')

  if (ext === '.xmind') {
    const { fromXmind } = await import('../core/import/xmind')
    return fromXmind(new Uint8Array(await file.arrayBuffer()))
  }

  const text = await file.text()
  if (ext === '.mm') return fromFreeMind(text)
  if (ext === '.opml') return fromOpml(text)
  if (ext === '.canvas') return fromObsidianCanvas(text, base)
  if (ext === '.xml') return /<opml[\s>]/i.test(text) ? fromOpml(text) : fromFreeMind(text)
  if (ext === '.json' || /^\s*[{[]/.test(text)) {
    if (/"edges"\s*:/.test(text) && /"nodes"\s*:\s*\[/.test(text) && /"fromNode"/.test(text)) return fromObsidianCanvas(text, base)
    return importJson(text)
  }
  return importMarkdown(text, base)
}
