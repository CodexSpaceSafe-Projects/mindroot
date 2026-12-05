import { create } from 'zustand'
import { mergeDocs } from '../sync/merge'
import { isTauri } from '../io/env'
import { store } from '../io/storage'
import { commit, markSaved, replaceDoc, useDoc } from '../state/doc'
import { createFromOutline, refreshLibrary } from '../state/library'
import { flushSave, pauseSaves, saveListeners } from '../state/persist'
import { askConfirm, askPrompt, goTo, toast, ui } from '../state/ui'
import type { Command } from '../ui/commands'
import type { AppEvent, Disposable, NewMapAction, NetRequest, NetResponse, Plugin, PluginContext, PluginManifest, SettingsPanel, StatusItem } from './types'

export interface PluginRecord {
  manifest: PluginManifest
  state: 'active' | 'disabled' | 'error'
  error?: string
}

type Contributed<T> = T & { pluginId: string }

interface RegistryState {
  plugins: PluginRecord[]
  commands: Contributed<Command>[]
  status: Contributed<StatusItem>[]
  panels: Contributed<SettingsPanel>[]
  /** Actions available from the new map area of the dashboard. */
  newMap: Contributed<NewMapAction>[]
  ready: boolean
}

export const useRegistry = create<RegistryState>(() => ({ plugins: [], commands: [], status: [], panels: [], newMap: [], ready: false }))
const set = useRegistry.setState

interface Loaded {
  plugin: Plugin
  disposables: Disposable[]
}
const loaded = new Map<string, Loaded>()
const pluginSources = new Map<string, Plugin>()
const handlers = new Map<AppEvent, Set<{ pluginId: string; fn: (p?: any) => void | Promise<void> }>>()

// ---------- settings storage ----------

async function readSettings(id: string): Promise<Record<string, unknown> | null> {
  try {
    if (isTauri) {
      const { invoke } = await import('@tauri-apps/api/core')
      const text = await invoke<string | null>('plugin_settings_get', { id })
      return text ? JSON.parse(text) : null
    }
    const t = localStorage.getItem(`mr.plugin.${id}`)
    return t ? JSON.parse(t) : null
  } catch {
    return null
  }
}

async function writeSettings(id: string, value: object) {
  if (isTauri) {
    const { invoke } = await import('@tauri-apps/api/core')
    await invoke('plugin_settings_set', { id, json: JSON.stringify(value) })
  } else localStorage.setItem(`mr.plugin.${id}`, JSON.stringify(value))
}

// ---------- network and secrets ----------

const isLocalHost = (u: URL) => u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]'

/** https only; plain http is allowed only to this computer (development and tests). */
function checkUrl(raw: string): URL {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    throw new Error('网址无效')
  }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLocalHost(u))) throw new Error('请使用 https:// 地址，只有本机地址可以使用 http')
  return u
}

async function netRequest(req: NetRequest): Promise<NetResponse> {
  checkUrl(req.url)
  if (isTauri) {
    const { invoke } = await import('@tauri-apps/api/core')
    return invoke<NetResponse>('net_request', { req: { method: 'GET', ...req } })
  }
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), req.timeoutMs ?? 60_000)
  try {
    const res = await fetch(req.url, { method: req.method ?? 'GET', headers: req.headers, body: req.body, signal: ctl.signal })
    return { status: res.status, body: await res.text() }
  } catch (error) {
    throw new Error(ctl.signal.aborted ? '请求超时' : '无法连接服务器，请检查网络连接', { cause: error })
  } finally {
    clearTimeout(timer)
  }
}

const secretKey = (pid: string, key: string) => `mr.secret.${pid}.${key}`

function makeSecrets(pid: string): NonNullable<PluginContext['secrets']> {
  if (isTauri) {
    const call = async <T,>(cmd: string, args: Record<string, unknown>) => (await import('@tauri-apps/api/core')).invoke<T>(cmd, { pluginId: pid, ...args })
    return {
      get: (key) => call<string | null>('secret_get', { key }),
      set: (key, value) => call<void>('secret_set', { key, value }),
      remove: (key) => call<void>('secret_remove', { key }),
    }
  }
  // In the browser, secrets stay in this tab's sessionStorage.
  return {
    get: async (key) => sessionStorage.getItem(secretKey(pid, key)),
    set: async (key, value) => void sessionStorage.setItem(secretKey(pid, key), value),
    remove: async (key) => void sessionStorage.removeItem(secretKey(pid, key)),
  }
}

// ---------- context ----------

function track<T extends Disposable>(l: Loaded, d: T): T {
  l.disposables.push(d)
  return d
}

function createContext(plugin: Plugin, l: Loaded): PluginContext {
  const m = plugin.manifest
  const pid = m.id
  return {
    manifest: m,
    isDesktop: isTauri,
    settings: {
      get: async <T extends object>(defaults: T) => ({ ...defaults, ...((await readSettings(pid)) ?? {}) }) as T,
      set: (v) => writeSettings(pid, v),
    },
    commands: {
      register(c) {
        const entry = { id: `${pid}:${c.id}`, title: c.title, group: c.group ?? m.name, hint: c.hint, run: () => void Promise.resolve(c.run()).catch((e) => toast(`${m.name}：${e instanceof Error ? e.message : e}`, 'error')), pluginId: pid }
        set((s) => ({ commands: [...s.commands.filter((x) => x.id !== entry.id), entry] }))
        return track(l, { dispose: () => set((s) => ({ commands: s.commands.filter((x) => x.id !== entry.id) })) })
      },
    },
    status: {
      register(item) {
        const entry = { ...item, id: `${pid}:${item.id}`, pluginId: pid }
        set((s) => ({ status: [...s.status.filter((x) => x.id !== entry.id), entry].sort((a, b) => (a.order ?? 100) - (b.order ?? 100)) }))
        return track(l, { dispose: () => set((s) => ({ status: s.status.filter((x) => x.id !== entry.id) })) })
      },
    },
    settingsPanel: {
      register(panel) {
        const entry = { ...panel, pluginId: pid }
        set((s) => ({ panels: [...s.panels.filter((x) => x.pluginId !== pid), entry] }))
        return track(l, { dispose: () => set((s) => ({ panels: s.panels.filter((x) => x.pluginId !== pid) })) })
      },
    },
    events: {
      on(event, fn) {
        const entry = { pluginId: pid, fn }
        if (!handlers.has(event)) handlers.set(event, new Set())
        handlers.get(event)!.add(entry)
        return track(l, { dispose: () => void handlers.get(event)?.delete(entry) })
      },
    },
    ui: {
      toast: (text, kind) => toast(text, kind),
      confirm: (o) => askConfirm(o),
      openSettings: (tab) => ui.setSettings(true, tab ?? pid),
      prompt: (o) => askPrompt(o),
    },
    library: {
      refresh: () => refreshLibrary(),
      async create(outline, opts) {
        const id = await createFromOutline(outline)
        if (opts?.open) goTo({ name: 'editor', id })
        return id
      },
    },
    newMap: {
      register(action) {
        const entry = { ...action, id: `${pid}:${action.id}`, pluginId: pid, run: () => void Promise.resolve(action.run()).catch((e) => toast(`${m.name}：${e instanceof Error ? e.message : e}`, 'error')) }
        set((s) => ({ newMap: [...s.newMap.filter((x) => x.id !== entry.id), entry] }))
        return track(l, { dispose: () => set((s) => ({ newMap: s.newMap.filter((x) => x.id !== entry.id) })) })
      },
    },
    docs: {
      openId: () => useDoc.getState().doc?.meta.id ?? null,
      current: () => useDoc.getState().doc,
      flush: () => flushSave(),
      pauseSaves: () => pauseSaves(),
      reloadOpen: reloadOpenDoc,
      // the label is for future history UI; every call is one undo step
      edit: (_label, recipe) => commit(recipe),
      selection: () => [...useDoc.getState().selection],
    },
    net: { request: netRequest },
    secrets: makeSecrets(pid),
  }
}

/**
 * Re-read the open map from disk after something else changed it. If the user has unsaved
 * edits, they are merged into the incoming version (same three-way merge as sync).
 */
export async function reloadOpenDoc() {
  const s = useDoc.getState()
  if (!s.doc) return
  const disk = await store.load(s.doc.meta.id)
  if (!disk) return
  const now = useDoc.getState()
  if (!now.doc || now.doc.meta.id !== disk.meta.id) return
  const unsaved = now.saveState === 'dirty' || now.saveState === 'saving'
  if (!unsaved) {
    if (disk.meta.updatedAt === now.doc.meta.updatedAt && JSON.stringify(disk.nodes) === JSON.stringify(now.doc.nodes)) return
    replaceDoc(disk, false)
    markSaved(disk)
    return
  }
  const r = mergeDocs((now.savedDoc ?? disk) as any, now.doc as any, disk as any)
  replaceDoc(r.doc, true)
  markSaved(disk)
}

// ---------- lifecycle ----------

async function activate(plugin: Plugin) {
  const id = plugin.manifest.id
  const l: Loaded = { plugin, disposables: [] }
  loaded.set(id, l)
  try {
    await plugin.activate(createContext(plugin, l))
    setRecord(id, { state: 'active', error: undefined })
  } catch (e) {
    console.error(`plugin ${id} failed to activate`, e)
    await deactivate(id)
    setRecord(id, { state: 'error', error: e instanceof Error ? e.message : String(e) })
  }
}

async function deactivate(id: string) {
  const l = loaded.get(id)
  if (!l) return
  loaded.delete(id)
  try {
    await l.plugin.deactivate?.()
  } catch (e) {
    console.error(`plugin ${id} failed to deactivate`, e)
  }
  for (const d of l.disposables.splice(0)) {
    try {
      d.dispose()
    } catch {
      /* ignore */
    }
  }
}

function setRecord(id: string, patch: Partial<PluginRecord>) {
  set((s) => ({ plugins: s.plugins.map((p) => (p.manifest.id === id ? { ...p, ...patch } : p)) }))
}

const CORE = 'mindroot.core'

interface CoreSettings {
  disabled: string[]
}

async function coreSettings(): Promise<CoreSettings> {
  const v = (await readSettings(CORE)) ?? {}
  return { disabled: Array.isArray(v.disabled) ? v.disabled.filter((id): id is string => typeof id === 'string' && pluginSources.has(id)) : [] }
}

/** Register the features bundled with the app and start the enabled ones. */
export async function startPlugins(plugins: readonly Plugin[]) {
  pluginSources.clear()
  for (const plugin of plugins) pluginSources.set(plugin.manifest.id, plugin)
  const core = await coreSettings()
  saveListeners.add(emitSaved)
  set({
    plugins: plugins.map((plugin) => ({
      manifest: plugin.manifest,
      state: core.disabled.includes(plugin.manifest.id) ? 'disabled' : 'active',
    })),
  })
  for (const plugin of plugins) if (!core.disabled.includes(plugin.manifest.id)) await activate(plugin)
  set({ ready: true })
  emit('app:ready')
}

const emitSaved = (id: string) => emit('doc:saved', { id })

export async function setPluginEnabled(id: string, enabled: boolean) {
  const plugin = pluginSources.get(id)
  if (!plugin) return
  const core = await coreSettings()
  core.disabled = core.disabled.filter((disabledId) => disabledId !== id)
  if (!enabled) core.disabled.push(id)
  await writeSettings(CORE, core)
  if (!enabled) {
    await deactivate(id)
    setRecord(id, { state: 'disabled', error: undefined })
  } else if (!loaded.has(id)) await activate(plugin)
}

// ---------- events ----------

export function emit(event: AppEvent, payload?: unknown) {
  for (const h of handlers.get(event) ?? []) {
    try {
      void Promise.resolve(h.fn(payload)).catch((e) => console.error(`plugin ${h.pluginId} ${event}`, e))
    } catch (e) {
      console.error(`plugin ${h.pluginId} ${event}`, e)
    }
  }
}

/** Like `emit`, but waits for async handlers (at most `timeoutMs`). */
export async function emitAndWait(event: AppEvent, payload?: unknown, timeoutMs = 8000) {
  const runs = [...(handlers.get(event) ?? [])].map((h) => Promise.resolve().then(() => h.fn(payload)).catch((e) => console.error(`plugin ${h.pluginId} ${event}`, e)))
  await Promise.race([Promise.all(runs), new Promise((r) => setTimeout(r, timeoutMs))])
}
