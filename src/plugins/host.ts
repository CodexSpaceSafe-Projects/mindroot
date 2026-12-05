import { create } from 'zustand'
import { isTauri } from '../io/env'
import { commit, useDoc } from '../state/doc'
import { createFromOutline } from '../state/library'
import { askPrompt, goTo, toast, ui } from '../state/ui'
import type { Command } from '../ui/commands'
import type { Disposable, NewMapAction, Plugin, PluginContext, PluginManifest, SettingsPanel, StatusItem } from './types'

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

// ---------- settings storage ----------

async function readSettings(id: string): Promise<Record<string, unknown> | null> {
  const text = isTauri
    ? await (await import('@tauri-apps/api/core')).invoke<string | null>('plugin_settings_get', { id })
    : localStorage.getItem(`mr.plugin.${id}`)
  if (text === null) return null
  const settings: unknown = JSON.parse(text)
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('设置文件格式无效。')
  return settings as Record<string, unknown>
}

async function writeSettings(id: string, value: object) {
  if (isTauri) {
    const { invoke } = await import('@tauri-apps/api/core')
    await invoke('plugin_settings_set', { id, json: JSON.stringify(value) })
  } else localStorage.setItem(`mr.plugin.${id}`, JSON.stringify(value))
}

// ---------- secrets ----------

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
    ui: {
      toast: (text, kind) => toast(text, kind),
      openSettings: (tab) => ui.setSettings(true, tab ?? pid),
      prompt: (o) => askPrompt(o),
    },
    library: {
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
      // the label is for future history UI; every call is one undo step
      edit: (_label, recipe) => commit(recipe),
      selection: () => [...useDoc.getState().selection],
    },
    secrets: makeSecrets(pid),
  }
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
  const v = (await readSettings(CORE).catch(() => null)) ?? {}
  return { disabled: Array.isArray(v.disabled) ? v.disabled.filter((id): id is string => typeof id === 'string' && pluginSources.has(id)) : [] }
}

/** Register the features bundled with the app and start the enabled ones. */
export async function startPlugins(plugins: readonly Plugin[]) {
  pluginSources.clear()
  for (const plugin of plugins) pluginSources.set(plugin.manifest.id, plugin)
  const core = await coreSettings()
  set({
    plugins: plugins.map((plugin) => ({
      manifest: plugin.manifest,
      state: core.disabled.includes(plugin.manifest.id) ? 'disabled' : 'active',
    })),
  })
  for (const plugin of plugins) if (!core.disabled.includes(plugin.manifest.id)) await activate(plugin)
  set({ ready: true })
}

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
