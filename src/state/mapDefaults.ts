import { create } from 'zustand'
import { normalizeMapStyle } from '../core/outline'
import type { MapDoc, MapStyle } from '../core/types'

const STORAGE_KEY = 'mr.map.defaults'

function readMapDefaults(): MapStyle | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    const raw: unknown = stored ? JSON.parse(stored) : null
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
    return normalizeMapStyle(raw as Partial<MapStyle>)
  } catch {
    return null
  }
}

export const useMapDefaults = create<{ defaults: MapStyle | null }>(() => ({ defaults: readMapDefaults() }))

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY || event.key === null) useMapDefaults.setState({ defaults: readMapDefaults() })
  })
}

function writeMapDefaults(defaults: MapStyle | null): boolean {
  try {
    if (defaults) localStorage.setItem(STORAGE_KEY, JSON.stringify(defaults))
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    return false
  }
  useMapDefaults.setState({ defaults })
  return true
}

export function saveMapDefaults(doc: MapDoc): boolean {
  return writeMapDefaults(normalizeMapStyle(doc))
}

export function resetMapDefaults(): boolean {
  return writeMapDefaults(null)
}

/** Read the current style before saving a new map, including maps created from a template. */
export function applyMapDefaults(doc: MapDoc): void {
  const defaults = readMapDefaults()
  if (!defaults) return
  Object.assign(doc, defaults)
  if (!defaults.font) delete doc.font
  if (!defaults.dir) delete doc.dir
  if (!defaults.customTheme) delete doc.customTheme
}
