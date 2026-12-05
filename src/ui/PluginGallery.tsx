import { useCallback, useEffect, useState } from 'react'
import { Download, Loader2, RefreshCw } from 'lucide-react'
import { isTauri } from '../io/env'
import { DEFAULT_INDEX_URL, entryState, parseIndex, type GalleryEntry } from '../plugins/gallery'
import { forgetPluginEnabled, netRequest, useRegistry } from '../plugins/host'
import type { PluginPermission } from '../plugins/types'
import { toast } from '../state/ui'

const URL_KEY = 'mr.gallery.url'
const PERMISSION_LABELS: Record<PluginPermission, { name: string; help: string }> = {
  native: { name: '原生访问', help: '可调用应用的原生命令，例如文件和 Git 操作' },
  net: { name: '网络访问', help: '可发送网络请求' },
  secrets: { name: '密钥存储', help: '可在此设备上保存 API 密钥等敏感信息' },
}

const readUrl = () => {
  try {
    return localStorage.getItem(URL_KEY)?.trim() || DEFAULT_INDEX_URL
  } catch {
    return DEFAULT_INDEX_URL
  }
}

/** Browse the published plugins and install them (desktop app). Every download is checked against the SHA-256 in the list. */
export function PluginGallery() {
  const installed = useRegistry((s) => s.plugins)
  const [url, setUrl] = useState(readUrl())
  const [entries, setEntries] = useState<GalleryEntry[] | null>(null)
  const [skipped, setSkipped] = useState(0)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [restart, setRestart] = useState(false)

  const load = useCallback(async (from: string) => {
    setLoading(true)
    setError('')
    try {
      const res = await netRequest({ url: from, method: 'GET', timeoutMs: 20_000 })
      if (res.status !== 200) throw new Error(`无法加载插件列表（服务器返回 ${res.status}）`)
      const r = parseIndex(res.body)
      setEntries(r.entries)
      setSkipped(r.skipped)
    } catch (e) {
      setEntries(null)
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(url)
    // load once when the tab opens; the refresh button reloads on demand
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const install = async (e: GalleryEntry) => {
    setBusy(e.id)
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      // the zip must be this plugin and ask for nothing beyond the permissions shown in this list
      await invoke<string>('plugin_install', { url: e.url, sha256: e.sha256, id: e.id, permissions: e.permissions })
      // a new plugin, or one that now asks for more, must be switched on again on purpose
      const have = installed.find((p) => p.manifest.id === e.id)
      if (!have || e.permissions.some((p) => !(have.manifest.permissions ?? []).includes(p))) await forgetPluginEnabled(e.id)
      setRestart(true)
      toast(`已安装 ${e.name}。请重启 Mindroot 后启用插件。`, 'success')
    } catch (err) {
      toast(`无法安装 ${e.name}：${err instanceof Error ? err.message : String(err)}`, 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <section aria-label="插件库" className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[13px] font-semibold">浏览插件</h3>
        <button className="btn icon" aria-label="重新加载列表" title="重新加载列表" onClick={() => void load(url)} disabled={loading}>
          {loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
        </button>
      </div>
      {error && <p className="text-[12.5px]" style={{ color: 'var(--danger)' }} role="alert">{error}</p>}
      {entries && entries.length === 0 && !error && <p className="text-[12.5px] text-muted">列表中还没有插件。</p>}
      {restart && <p className="rounded-lg bg-hover px-3 py-2 text-[12.5px]" role="status">请重启 Mindroot。新安装的插件默认关闭，需要手动启用。</p>}
      <ul className="space-y-2">
        {(entries ?? []).map((e) => {
          const state = entryState(e, installed.map((p) => ({ id: p.manifest.id, version: p.manifest.version })))
          return (
            <li key={e.id} data-gallery-entry={e.id} className="flex items-start gap-3 rounded-xl border border-line p-3.5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13.5px] font-semibold">{e.name}</span>
                  <span className="text-[11.5px] text-muted">v{e.version}{e.author ? ` · ${e.author}` : ''}</span>
                  {e.permissions.map((p) => (
                    <span key={p} title={PERMISSION_LABELS[p].help} data-permission={p} className="rounded-md bg-hover px-1.5 py-0.5 text-[11px] text-muted">
                      {PERMISSION_LABELS[p].name}
                    </span>
                  ))}
                </div>
                {e.description && <p className="mt-0.5 text-[12.5px] leading-snug text-muted" dir="auto">{e.description}</p>}
              </div>
              {state === 'installed' ? (
                <span className="mt-1 shrink-0 text-[12.5px] text-muted">已安装</span>
              ) : (
                <button className="btn bordered shrink-0" disabled={!isTauri || busy !== null} title={isTauri ? undefined : '请在桌面版中安装插件'} onClick={() => void install(e)}>
                  {busy === e.id ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} {state === 'update' ? '更新' : '安装'}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {skipped > 0 && <p className="text-[12px] text-muted">已跳过 {skipped} 个无效条目。</p>}
      <label className="block text-[12px] text-muted">
        <span className="mb-1 block">列表地址</span>
        <input className="field" aria-label="插件列表地址" value={url} spellCheck={false}
          onChange={(e) => { setUrl(e.target.value); try { localStorage.setItem(URL_KEY, e.target.value.trim()) } catch { /* ignore */ } }}
          onBlur={() => void load(url)} />
      </label>
      <p className="text-[11.5px] text-muted">插件可以完整访问应用，请仅安装你信任的插件。下载时会核对列表中的校验和。</p>
    </section>
  )
}
