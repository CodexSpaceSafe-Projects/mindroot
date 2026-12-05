import { prepareForSave, store } from '../io/storage'
import { updateDigest } from './digest'
import { setSaveState, useDoc } from './doc'

const DEBOUNCE_MS = 600
let timer: ReturnType<typeof setTimeout> | null = null
let inflight: Promise<void> | null = null

/** Write the open map now (no-op when nothing changed). */
export async function flushSave(): Promise<void> {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  if (inflight) await inflight
  const { doc, saveState } = useDoc.getState()
  if (!doc || saveState !== 'dirty') return
  setSaveState('saving')
  inflight = (async () => {
    try {
      const copy = structuredClone(doc)
      prepareForSave(copy)
      await store.save(copy)
      updateDigest(copy)
      // If the user kept typing while we wrote, stay dirty and save again.
      if (useDoc.getState().doc === doc) setSaveState('saved')
      else {
        setSaveState('dirty')
        scheduleSave()
      }
    } catch (e) {
      console.error('保存失败', e)
      setSaveState('error', e instanceof Error ? e.message : String(e))
    } finally {
      inflight = null
    }
  })()
  await inflight
}

export function scheduleSave() {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => void flushSave(), DEBOUNCE_MS)
}

export function startAutosave() {
  useDoc.subscribe((s, prev) => {
    if (s.doc !== prev.doc && s.saveState === 'dirty') scheduleSave()
  })
  const flushNow = () => void flushSave()
  addEventListener('beforeunload', flushNow)
  addEventListener('pagehide', flushNow)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushNow()
  })
  // Retry after a failed save when the user edits again or on a timer.
  setInterval(() => {
    if (useDoc.getState().saveState === 'error') {
      useDoc.setState({ saveState: 'dirty' })
      scheduleSave()
    }
  }, 15000)
}
