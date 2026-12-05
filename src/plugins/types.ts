import type { ReactNode } from 'react'
import type { MapDoc } from '../core/types'

export interface NetRequest {
  url: string
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  headers?: Record<string, string>
  body?: string
  timeoutMs?: number
}

export interface NetResponse {
  status: number
  body: string
}

/** Stable settings namespace and display information for a built-in feature. */
export interface PluginManifest {
  id: string
  name: string
  version: string
  description?: string
}

export interface Disposable {
  dispose(): void
}

export interface PluginCommand {
  /** Unique inside the plugin. */
  id: string
  title: string
  /** Group label in the command palette. Defaults to the plugin name. */
  group?: string
  /** Shortcut text shown on the right, for display only. */
  hint?: string
  run(): void | Promise<void>
}

export interface StatusItem {
  id: string
  /** Lower numbers come first. */
  order?: number
  /** A small React element; it re-renders itself (use your own store or hooks). */
  render(): ReactNode
}

export interface SettingsPanel {
  title: string
  render(): ReactNode
}

/** One idea of a new map: its text, optional notes, and the ideas under it. */
export interface OutlineIdea {
  text: string
  notes?: string
  children?: OutlineIdea[]
}

/** A dialog that asks the user for text. */
export interface PromptOptions {
  title: string
  body?: string
  placeholder?: string
  /** A text area with several lines instead of one line. */
  multiline?: boolean
  confirmLabel: string
  initial?: string
  /**
   * Work to do with the text while the dialog stays open and shows that it is busy.
   * Return a message to show it as an error and keep the dialog open (the user's text is kept).
   * Return nothing to close the dialog. `state.cancelled()` is true when the user closed the dialog
   * in the meantime: drop your result then. `state.status(text)` says what you do now; the dialog
   * shows it beside a spinner and the seconds since the start.
   */
  submit?(value: string, state: { cancelled(): boolean; status(text: string): void }): Promise<string | void>
}

/** A button in the new map area of the dashboard. */
export interface NewMapAction {
  /** Unique inside the plugin. */
  id: string
  title: string
  /** Shown as a tooltip. */
  hint?: string
  icon?: ReactNode
  run(): void | Promise<void>
}

export type AppEvent =
  /** All plugins are loaded. */
  | 'app:ready'
  /** The window is closing. Handlers may be async; the app waits a few seconds for them. */
  | 'app:before-quit'
  | 'doc:opened'
  | 'doc:saved'
  | 'doc:closed'

export interface PluginContext {
  manifest: PluginManifest
  /** True in the desktop app. */
  isDesktop: boolean
  settings: {
    /** Saved settings merged over `defaults`. */
    get<T extends object>(defaults: T): Promise<T>
    set(value: object): Promise<void>
  }
  commands: { register(command: PluginCommand): Disposable }
  status: { register(item: StatusItem): Disposable }
  settingsPanel: { register(panel: SettingsPanel): Disposable }
  events: { on(event: AppEvent, handler: (payload?: any) => void | Promise<void>): Disposable }
  ui: {
    toast(text: string, kind?: 'info' | 'error' | 'success'): void
    confirm(opts: { title: string; body?: string; confirmLabel: string; danger?: boolean }): Promise<boolean>
    openSettings(tab?: string): void
    /** Ask the user for text. Resolves with the text, or null when the user cancelled. */
    prompt(opts: PromptOptions): Promise<string | null>
  }
  library: {
    /** Re-read the list of maps (after files changed on disk). */
    refresh(): Promise<void>
    /** Make a new map from a tree of ideas. Returns the id of the map. `open` shows it in the editor. */
    create(outline: OutlineIdea, opts?: { open?: boolean }): Promise<string>
  }
  /** Add a button to the new map area of the dashboard. */
  newMap: { register(action: NewMapAction): Disposable }
  docs: {
    /** Id of the map open in the editor, or null. */
    openId(): string | null
    /** The open map (read-only snapshot), or null. A new object after every change. */
    current(): Readonly<MapDoc> | null
    /** Write the open map now. */
    flush(): Promise<void>
    /** Hold autosave while you change files on disk. Call the returned function to resume. */
    pauseSaves(): () => void
    /** Re-read the open map from disk, merging any unsaved edits into it. */
    reloadOpen(): Promise<void>
    /** Change the open map. One call is one undo step. False when no map is open or nothing changed. */
    edit(label: string, recipe: (draft: MapDoc) => void): boolean
    /** Ids of the selected nodes in the open map. */
    selection(): string[]
  }
  /** HTTP requests. HTTPS only, with plain HTTP allowed for localhost. */
  net?: { request(req: NetRequest): Promise<NetResponse> }
  /** Secrets in the desktop application data directory or the browser session, outside the vault. */
  secrets?: {
    get(key: string): Promise<string | null>
    set(key: string, value: string): Promise<void>
    remove(key: string): Promise<void>
  }
}

/** A feature shipped with the app. Its contributions are disposed when it is turned off. */
export interface Plugin {
  manifest: PluginManifest
  activate(ctx: PluginContext): void | Promise<void>
  deactivate?(): void | Promise<void>
}
