import * as Y from 'yjs'
import { WebsocketProvider } from 'y-websocket'
import { prepareForSave, store } from '../../../io/storage'
import { refreshLibrary } from '../../../state/library'
import { goTo } from '../../../state/ui'
import type { Plugin, PluginContext } from '../../types'
import { isEmptyY, yToDoc } from './bind'
import { CollabSettings } from './CollabSettings'
import { roomName, roomToken } from './crypto'
import { decodeInvite, encodeInvite, validServerUrl, type Invite } from './invite'
import { Session, useCollab } from './session'

/** Where and how one map is shared. The token is kept with the secrets of the app, under `token:<mapId>`. */
export interface Connection {
  serverUrl: string
  room: string
}

export interface CollabSettingsData {
  /** Server used when YOU share a map. */
  serverUrl: string
  name: string
  /** One entry per shared map (maps you shared and maps you joined). They reconnect when opened. */
  connections: Record<string, Connection>
}

export const COLLAB_DEFAULTS: CollabSettingsData = { serverUrl: '', name: '', connections: {} }
/** The master secret. Only needed to share your own maps; invitees never get it. */
const SECRET_KEY = 'secret'
const tokenKey = (mapId: string) => `token:${mapId}`

let session: Session | null = null

async function connect(ctx: PluginContext, mapId: string) {
  session?.dispose()
  session = null
  const cfg = await ctx.settings.get(COLLAB_DEFAULTS)
  const conn = cfg.connections[mapId]
  const token = (await ctx.secrets!.get(tokenKey(mapId))) ?? ''
  if (!conn || !token || !validServerUrl(conn.serverUrl)) return
  if (ctx.docs.openId() !== mapId) return // the map changed while we read the settings
  session = Session.open({ ctx, serverUrl: conn.serverUrl, room: conn.room, token, name: cfg.name, mapId })
}

function stop() {
  session?.dispose()
  session = null
}

async function share(ctx: PluginContext) {
  const doc = ctx.docs.current()
  const mapId = ctx.docs.openId()
  if (!doc || !mapId) return ctx.ui.toast('请先打开一张思维导图', 'info')
  const cfg = await ctx.settings.get(COLLAB_DEFAULTS)
  const secret = (await ctx.secrets!.get(SECRET_KEY)) ?? ''
  const existing = cfg.connections[mapId]
  if (existing && (await ctx.secrets!.get(tokenKey(mapId)))) {
    // already shared (or joined): just make sure it is connected and hand out the invite
    await connect(ctx, mapId)
    return copyInvite(ctx)
  }
  if (!cfg.serverUrl || !secret) {
    ctx.ui.toast('请先在「设置 → 实时协作」中填写服务器地址和密钥', 'error')
    return ctx.ui.openSettings()
  }
  if (!validServerUrl(cfg.serverUrl)) {
    ctx.ui.toast('服务器地址必须以 wss:// 开头，仅本机可以使用 ws://', 'error')
    return ctx.ui.openSettings()
  }
  // a fresh random part in every share: stopping and sharing again makes a NEW room, so old invites lead nowhere
  const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')
  const room = await roomName(secret, `${mapId}:${nonce}`)
  await ctx.secrets!.set(tokenKey(mapId), await roomToken(secret, room))
  await ctx.settings.set({ ...cfg, connections: { ...cfg.connections, [mapId]: { serverUrl: cfg.serverUrl, room } } })
  await connect(ctx, mapId)
  await copyInvite(ctx)
}

async function copyInvite(ctx: PluginContext) {
  const doc = ctx.docs.current()
  if (!doc) return
  const cfg = await ctx.settings.get(COLLAB_DEFAULTS)
  const conn = cfg.connections[doc.meta.id]
  const token = (await ctx.secrets!.get(tokenKey(doc.meta.id))) ?? ''
  if (!conn || !token) return ctx.ui.toast('此思维导图尚未共享。请先选择「实时共享此思维导图…」。', 'info')
  const text = encodeInvite({ serverUrl: conn.serverUrl, room: conn.room, token, mapId: doc.meta.id, title: doc.meta.title })
  try {
    await navigator.clipboard.writeText(text)
    ctx.ui.toast('已复制邀请。它仅能打开这一张思维导图，请私下发送，因为持有邀请的人都能查看和编辑此导图。', 'success')
  } catch {
    ctx.ui.toast('无法将邀请复制到剪贴板。', 'error')
  }
}

async function unshare(ctx: PluginContext) {
  const mapId = ctx.docs.openId()
  if (!mapId) return
  const cfg = await ctx.settings.get(COLLAB_DEFAULTS)
  const { [mapId]: _gone, ...rest } = cfg.connections
  await ctx.settings.set({ ...cfg, connections: rest })
  await ctx.secrets!.remove(tokenKey(mapId))
  stop()
  ctx.ui.toast('已停止共享此思维导图。每位参与者都会保留自己的副本。', 'info')
}

/** Try the credentials of an invite: connect, wait for the first sync, and report. Never stores anything. */
async function fetchSharedMap(invite: Invite): Promise<{ ok: true; ydoc: Y.Doc; close(): void } | { ok: false; message: string }> {
  const ydoc = new Y.Doc()
  const provider = new WebsocketProvider(invite.serverUrl, invite.room, ydoc, { params: { token: invite.token }, disableBc: true })
  const close = () => {
    provider.destroy()
    ydoc.destroy()
  }
  const got = await new Promise<'ok' | 'denied' | 'timeout'>((resolve) => {
    const timer = setTimeout(() => resolve('timeout'), 15_000)
    provider.on('sync', (s: boolean) => s && (clearTimeout(timer), resolve('ok')))
    provider.on('connection-close', (e: CloseEvent | null) => e?.code === 4401 && (clearTimeout(timer), resolve('denied')))
  })
  if (got === 'denied') return close(), { ok: false, message: '服务器拒绝了此邀请。' }
  if (got === 'timeout') return close(), { ok: false, message: '无法连接服务器，请检查邀请和网络连接。' }
  return { ok: true, ydoc, close }
}

/**
 * Join a map from an invite.
 *  - A map you do not have yet is downloaded first; the invite is remembered only after that worked.
 *  - A map you already have is merged with the shared one, after you confirm.
 *  - If that map is already shared through another server or room, replacing it needs your confirmation too.
 * Joining never changes the connections of other maps and never touches your own secret.
 */
export async function joinFromInvite(ctx: PluginContext, text: string): Promise<{ ok: boolean; message: string }> {
  const invite = decodeInvite(text)
  if (!invite) return { ok: false, message: '此邀请无效。' }
  const cfg = await ctx.settings.get(COLLAB_DEFAULTS)
  const existing = cfg.connections[invite.mapId]
  const local = await store.load(invite.mapId)
  const host = new URL(invite.serverUrl).host

  if (existing && (existing.serverUrl !== invite.serverUrl || existing.room !== invite.room)) {
    const yes = await ctx.ui.confirm({
      title: '更改此思维导图的共享连接？',
      body: `此思维导图当前通过 ${new URL(existing.serverUrl).host} 共享。此邀请会改为通过 ${host} 共享。请确认你信任发送邀请的人。`,
      confirmLabel: '更改',
      danger: true,
    })
    if (!yes) return { ok: false, message: '操作已取消。' }
  } else if (local && !existing) {
    const yes = await ctx.ui.confirm({
      title: '与共享的思维导图合并？',
      body: `本机已有一张标识相同的思维导图。加入后，它会与 ${host} 上的导图合并，本机的更改也会对其他参与者可见。请确认你信任发送邀请的人。`,
      confirmLabel: '加入并合并',
    })
    if (!yes) return { ok: false, message: '操作已取消。' }
  }

  if (!local) {
    const r = await fetchSharedMap(invite)
    if (!r.ok) return r
    try {
      if (isEmptyY(r.ydoc)) return { ok: false, message: '此思维导图为空或已停止共享。' }
      const now = Date.now()
      const doc = yToDoc(r.ydoc, { id: invite.mapId, title: invite.title || '共享思维导图', createdAt: now, updatedAt: now, nodeCount: 0, tags: [] })
      prepareForSave(doc)
      await store.save(doc)
      await refreshLibrary()
    } finally {
      r.close()
    }
  }
  // it worked (or you confirmed): remember this map's credentials, and only this map's
  await ctx.secrets!.set(tokenKey(invite.mapId), invite.token)
  await ctx.settings.set({ ...cfg, connections: { ...cfg.connections, [invite.mapId]: { serverUrl: invite.serverUrl, room: invite.room } } })
  goTo({ name: 'editor', id: invite.mapId })
  return { ok: true, message: '已加入并打开思维导图。' }
}

export const collabPlugin: Plugin = {
  manifest: {
    id: 'mindroot.collab',
    name: '实时协作',
    version: '1.0.0',
    description: '通过自行运行的中继服务器，与他人同时编辑同一张思维导图。离线编辑会在重新联网后合并。',
    permissions: ['secrets'],
  },
  activate(ctx) {
    const cmd = (id: string, title: string, run: () => void | Promise<void>) => ctx.commands.register({ id, title, group: '协作', run })
    cmd('share', '实时共享此思维导图…', () => share(ctx))
    cmd('invite', '复制此思维导图的共享邀请', () => copyInvite(ctx))
    cmd('stop', '停止共享此思维导图', () => unshare(ctx))
    cmd('join', '加入共享思维导图…', () => ctx.ui.openSettings())
    ctx.settingsPanel.register({ title: '实时协作', render: () => <CollabSettings ctx={ctx} /> })
    ctx.status.register({ id: 'live', order: 20, render: () => <LiveChip /> })
    ctx.events.on('doc:opened', (p) => void connect(ctx, (p as { id: string }).id).catch((e) => console.error('live session failed', e)))
    ctx.events.on('doc:closed', stop)
    ctx.events.on('app:before-quit', stop)
    // the plugin was switched on while a map is open
    const open = ctx.docs.openId()
    if (open) void connect(ctx, open).catch(() => {})
  },
  deactivate() {
    stop()
  },
}

function LiveChip() {
  const { status, others, message } = useCollab()
  if (status === 'off') return null
  const text = {
    connecting: '连接中…',
    live: others > 0 ? `协作中 · 另有 ${others} 人在线` : '协作中 · 仅你在线',
    offline: '离线 · 已保留编辑',
    denied: '无权加入',
    error: '共享异常',
  }[status]
  const color = status === 'live' ? '#16a34a' : status === 'connecting' ? '#d97706' : '#dc2626'
  return (
    <span className="no-drag flex items-center gap-1.5 text-[12px] text-muted" role="status" aria-live="polite" title={message || undefined} data-collab-status={status}>
      <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: color }} />
      {text}
    </span>
  )
}
