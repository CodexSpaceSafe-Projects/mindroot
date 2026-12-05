import { useEffect, useRef, useState } from 'react'
import { autoCheckEnabled, setAutoCheck, updater, useUpdater } from '../io/updater'
import { askConfirm, toast } from '../state/ui'
import { PluginGallery } from './PluginGallery'
import { registerCaptureShortcut } from '../io/captureShortcut'
import { DEFAULT_SHORTCUT, getInboxName, getShortcut, setInboxName, setShortcut } from '../state/capture'
import { Blocks, FolderOpen, Moon, Puzzle, Settings2, Sun, Monitor, X } from 'lucide-react'
import { isMac, isTauri } from '../io/env'
import { getSecretStore, setSecretStore, type SecretStore } from '../io/secretStore'
import { forgetPluginEnabled, setPluginEnabled, useRegistry, type PluginRecord } from '../plugins/host'
import { applyTheme, ui, useUi } from '../state/ui'
import { Modal } from './Overlays'

export function SettingsDialog() {
  const open = useUi((s) => s.settingsOpen)
  if (!open) return null
  return <Inner />
}

function Inner() {
  const tab = useUi((s) => s.settingsTab)
  const panels = useRegistry((s) => s.panels)
  const active = tab === 'general' || tab === 'plugins' || panels.some((p) => p.pluginId === tab) ? tab : 'general'
  const nav = (id: string, label: string, icon: React.ReactNode) => (
    <button key={id} onClick={() => ui.setSettings(true, id)} aria-current={active === id ? 'page' : undefined}
      className={`flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-left text-[13px] sm:w-full ${active === id ? 'bg-active text-accent' : 'hover:bg-hover'}`}>
      {icon} <span className="truncate">{label}</span>
    </button>
  )
  const panel = panels.find((p) => p.pluginId === active)
  // on a phone the sections are a row that scrolls sideways: keep the open one in view
  const navRef = useRef<HTMLElement>(null)
  useEffect(() => {
    navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ inline: 'center', block: 'nearest' })
  }, [active])

  return (
    <Modal onClose={() => ui.setSettings(false)} label="设置" width={860} top="7vh">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 className="text-[15px] font-semibold">设置</h2>
        <button className="btn icon" aria-label="关闭" onClick={() => ui.setSettings(false)}><X size={16} /></button>
      </div>
      <div className="grid min-h-[420px] max-h-[74vh] sm:grid-cols-[210px_1fr]">
        {/* a phone: one row of tabs that scrolls sideways, so the panel gets the screen; wider: a column */}
        <nav ref={navRef} className="flex gap-1 overflow-x-auto border-b border-line p-2 sm:block sm:space-y-0.5 sm:overflow-x-visible sm:overflow-y-auto sm:border-b-0 sm:border-r sm:p-2.5" aria-label="设置分类">
          {nav('general', '常规', <Settings2 size={15} />)}
          {nav('plugins', '插件', <Blocks size={15} />)}
          {panels.length > 0 && <div className="label hidden px-2.5 pb-1 pt-3 sm:block">插件设置</div>}
          {panels.map((p) => nav(p.pluginId, p.title, <Puzzle size={15} />))}
        </nav>
        <div className="overflow-y-auto p-5">
          {active === 'general' && <General />}
          {active === 'plugins' && <Plugins />}
          {panel && (
            <div>
              <h3 className="mb-4 text-[15px] font-semibold">{panel.title}</h3>
              {panel.render()}
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}

function General() {
  const mode = useUi((s) => s.themeMode)
  const opts = [['light', '浅色', Sun], ['dark', '深色', Moon], ['system', '跟随系统', Monitor]] as const
  return (
    <div className="space-y-6">
      <section>
        <div className="label mb-2">外观</div>
        <div className="seg">
          {opts.map(([id, label, Icon]) => (
            <button key={id} className={mode === id ? 'on' : ''} onClick={() => applyTheme(id)}><Icon size={13} className="mr-1 inline" /> {label}</button>
          ))}
        </div>
      </section>
      <section>
        <div className="label mb-2">键盘</div>
        <button className="btn bordered" onClick={() => { ui.setSettings(false); ui.setHelp(true) }}>查看所有快捷键</button>
      </section>
      {isTauri && <UpdateSettings />}
      {isTauri && <CaptureSettings />}
      {isTauri && <SecretSettings />}
    </div>
  )
}

/** Check for a new version, install it, and restart. Updates are signed; anything else is refused. */
function UpdateSettings() {
  const { state, current } = useUpdater()
  const [auto, setAuto] = useState(autoCheckEnabled())
  useEffect(() => {
    void updater.load()
  }, [])
  const busy = state.kind === 'checking' || state.kind === 'downloading'
  return (
    <section>
      <div className="label mb-2">更新</div>
      <p className="mb-2.5 text-[12.5px] text-muted">当前版本为 Mindroot {current || '…'}。</p>
      <div className="flex flex-wrap items-center gap-2.5">
        {state.kind === 'available' ? (
          <button className="btn primary" onClick={() => void updater.install()}>安装 {state.version} 版</button>
        ) : state.kind === 'ready' ? (
          <button className="btn primary" onClick={() => void updater.restart()}>重启以完成更新</button>
        ) : (
          <button className="btn bordered" disabled={busy} onClick={() => void updater.check()}>{state.kind === 'checking' ? '正在检查…' : '检查更新'}</button>
        )}
        <label className="flex cursor-pointer items-center gap-2 text-[12.5px]">
          <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={auto} onChange={(e) => { setAuto(e.target.checked); setAutoCheck(e.target.checked) }} />
          启动 Mindroot 时检查更新
        </label>
      </div>
      <div className="mt-2.5 text-[12.5px]" role="status" aria-live="polite" data-testid="update-status">
        {state.kind === 'uptodate' && '当前已是最新版本。'}
        {state.kind === 'available' && (
          <div>
            <b>发现新版本 {state.version}。</b>
            {state.notes && <p className="mt-1 whitespace-pre-wrap text-muted" dir="auto">{state.notes}</p>}
          </div>
        )}
        {state.kind === 'downloading' && `正在下载… ${state.percent}%`}
        {state.kind === 'ready' && `已安装 ${state.version} 版。请重启以使用新版本。`}
        {state.kind === 'error' && <span style={{ color: 'var(--danger)' }}>{state.message}</span>}
      </div>
    </section>
  )
}

/** Where API keys and relay secrets are kept: a private file (no password dialog) or the system keychain. */
function SecretSettings() {
  const [mode, setMode] = useState<SecretStore | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    void getSecretStore().then(setMode).catch((e) => setError(String(e instanceof Error ? e.message : e)))
  }, [])
  const change = async (next: SecretStore) => {
    if (next === mode || busy) return
    setBusy(true)
    setError('')
    try {
      await setSecretStore(next)
      setMode(next)
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e))
    } finally {
      setBusy(false)
    }
  }
  const opts: [SecretStore, string][] = [['file', '应用文件'], ['keychain', '系统钥匙串']]
  return (
    <section>
      <div className="label mb-2">密钥</div>
      <p className="mb-2.5 text-[12.5px] text-muted">设置 Mindroot 保存 API 密钥和中继密钥的位置。密钥存储与导图和 Git 仓库隔离。</p>
      <div className="seg" role="radiogroup" aria-label="密钥存储位置">
        {opts.map(([id, label]) => (
          <button key={id} role="radio" aria-checked={mode === id} disabled={busy || mode === null} className={mode === id ? 'on' : ''} onClick={() => void change(id)}>{label}</button>
        ))}
      </div>
      <p className="mt-2.5 text-[12.5px] text-muted" role="status" aria-live="polite" data-testid="secret-store-status">
        {error ? <span style={{ color: 'var(--danger)' }}>{error}</span>
          : mode === 'file' ? '存入应用数据目录中的文件，仅你的用户账户可读取，无需输入密码。'
          : mode === 'keychain' ? (isMac
            ? '存入 macOS 钥匙串。由于 Mindroot 暂无 Apple 签名，每次更新后 macOS 都会要求输入密码。'
            : '存入系统钥匙串。')
          : '…'}
      </p>
    </section>
  )
}

/** Quick capture: the system-wide shortcut and the name of the map that collects the notes. */
function CaptureSettings() {
  const [shortcut, setShortcutText] = useState(getShortcut())
  const [inbox, setInbox] = useState(getInboxName())
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const apply = async () => {
    const ok = await registerCaptureShortcut(shortcut.trim() || DEFAULT_SHORTCUT)
    if (ok) {
      setShortcut(shortcut)
      setMsg({ ok: true, text: `在任意应用中按 ${shortcut.trim() || DEFAULT_SHORTCUT} 即可快速记录想法。` })
    } else {
      await registerCaptureShortcut(getShortcut()) // put the old one back
      setMsg({ ok: false, text: '快捷键无效或已被其他应用占用。请继续使用原快捷键。' })
    }
  }
  return (
    <section>
      <div className="label mb-2">快速记录</div>
      <p className="mb-2.5 text-[12.5px] text-muted">在任意应用中打开快速记录窗口，输入想法并按 Enter，即可添加到指定导图。</p>
      <div className="grid gap-2.5 sm:grid-cols-[1fr_auto]">
        <label className="text-[12.5px]">
          <span className="mb-1 block text-muted">快捷键，例如 Alt+Shift+Space 或 CommandOrControl+Shift+N</span>
          <input className="field" aria-label="快速记录快捷键" value={shortcut} spellCheck={false} onChange={(e) => setShortcutText(e.target.value)} />
        </label>
        <button className="btn bordered self-end" onClick={() => void apply()}>应用</button>
      </div>
      <label className="mt-2.5 block text-[12.5px]">
        <span className="mb-1 block text-muted">用于汇总记录的导图</span>
        <input className="field" aria-label="收件箱导图名称" dir="auto" value={inbox} onChange={(e) => { setInbox(e.target.value); setInboxName(e.target.value) }} />
      </label>
      {msg && <p className="mt-2 text-[12.5px]" role="status" style={{ color: msg.ok ? undefined : 'var(--danger)' }}>{msg.text}</p>}
    </section>
  )
}

function Plugins() {
  const plugins = useRegistry((s) => s.plugins)
  const [path, setPath] = useState('')
  useEffect(() => {
    if (!isTauri) return
    void import('@tauri-apps/api/core').then(({ invoke }) => invoke<string>('plugins_path').then(setPath).catch(() => {}))
  }, [])
  return (
    <div className="space-y-4">
      <p className="text-[13px] text-muted">插件可以添加命令、状态指示和设置项。内置插件和手动安装的插件使用同一套插件 API。</p>
      <ul className="space-y-2">
        {plugins.map((p) => <PluginRow key={p.manifest.id} p={p} />)}
      </ul>
      <PluginGallery />
      {isTauri && (
        <div className="rounded-xl border border-dashed border-[var(--line-strong)] p-3.5 text-[12.5px] text-muted">
          <div className="mb-1 flex items-center gap-1.5 font-medium text-ink"><FolderOpen size={14} /> 安装插件</div>
          将插件文件夹（包含 <code>manifest.json</code> 和 <code>index.js</code>）放到以下位置，再重启 Mindroot。
          <code className="mt-1 block break-all text-ink">{path || '…'}</code>
          安装后的插件默认关闭。插件可以完整访问应用，所以请仅启用你信任的代码。
        </div>
      )}
    </div>
  )
}

function PluginRow({ p }: { p: PluginRecord }) {
  const on = p.state === 'active'
  const hasNative = p.manifest.permissions?.includes('native')
  return (
    <li className="flex items-start gap-3 rounded-xl border border-line p-3.5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13.5px] font-semibold">{p.manifest.name}</span>
          <span className="text-[11.5px] text-muted">v{p.manifest.version}</span>
          {p.builtin ? <Tag>内置</Tag> : <Tag>已安装</Tag>}
          {hasNative && <Tag title="可调用应用的原生命令，例如文件和 Git 操作">原生访问</Tag>}
        </div>
        {p.manifest.description && <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{p.manifest.description}</p>}
        {p.state === 'error' && <p className="mt-1 text-[12.5px] text-danger" role="alert">无法启动：{p.error}</p>}
        {!p.builtin && isTauri && (
          <button className="mt-1.5 text-[12px] text-muted hover:text-ink" onClick={async () => {
            if (!(await askConfirm({ title: `移除 ${p.manifest.name}？`, body: '插件文件夹将被删除。请重启 Mindroot 以完成移除。', confirmLabel: '移除', danger: true }))) return
            try {
              const { invoke } = await import('@tauri-apps/api/core')
              await invoke('plugin_uninstall', { id: p.manifest.id })
              await forgetPluginEnabled(p.manifest.id) // a plugin installed again later starts switched off
              toast(`已移除 ${p.manifest.name}。请重启 Mindroot 以完成操作。`, 'success')
            } catch (e) {
              toast(`无法移除插件：${e instanceof Error ? e.message : e}`, 'error')
            }
          }}>移除</button>
        )}
      </div>
      <label className="relative mt-0.5 inline-flex shrink-0 cursor-pointer items-center" title={on ? '停用' : '启用'}>
        <input type="checkbox" role="switch" className="peer sr-only" checked={on} disabled={p.state === 'error' && !p.builtin} onChange={(e) => void setPluginEnabled(p.manifest.id, e.target.checked)} aria-label={`启用 ${p.manifest.name}`} />
        <span className="h-5 w-9 rounded-full bg-[var(--line-strong)] transition-colors peer-checked:bg-[var(--accent)] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-[var(--accent)]" />
        <span className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform peer-checked:translate-x-4" />
      </label>
    </li>
  )
}

const Tag = ({ children, title }: { children: React.ReactNode; title?: string }) => (
  <span title={title} className="rounded-md bg-hover px-1.5 py-0.5 text-[11px] text-muted">{children}</span>
)
