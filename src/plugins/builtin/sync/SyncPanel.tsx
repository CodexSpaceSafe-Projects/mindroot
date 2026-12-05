import { useState } from 'react'
import { AlertTriangle, Check, CloudOff, GitBranch, Loader2, RefreshCw, Unplug } from 'lucide-react'
import { ago } from '../../../ui/time'
import { getController, isValidRemote } from './controller'
import { useSync } from './state'

const field = 'flex flex-col gap-1.5'
const hint = 'text-[12px] leading-snug text-muted'

export function SyncPanel({ desktop }: { desktop: boolean }) {
  const s = useSync()
  const c = getController()
  const [url, setUrl] = useState(s.settings.remoteUrl)
  const [branch, setBranch] = useState(s.settings.branch)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  if (!desktop)
    return <p className="text-[13px] text-muted">Git 同步仅在桌面版可用。此浏览器中的思维导图不会通过 Git 同步。</p>
  if (!c) return <Loader2 className="animate-spin text-muted" />
  if (s.gitMissing)
    return (
      <div className="flex gap-3 rounded-xl border border-[var(--danger)] p-3 text-[13px]">
        <AlertTriangle size={18} className="mt-0.5 shrink-0 text-danger" />
        <div>
          <div className="font-medium">尚未安装 Git</div>
          <p className={hint}>请先安装 Git（例如使用 <code>brew install git</code> 或从 git-scm.com 下载），然后重启 Mindroot。</p>
        </div>
      </div>
    )

  const connected = s.settings.enabled && !!s.settings.remoteUrl
  const dirty = url.trim() !== s.settings.remoteUrl || branch.trim() !== s.settings.branch

  const connect = async () => {
    setFormError(null)
    setBusy(true)
    try {
      await c.connect(url, branch)
    } catch (e) {
      setFormError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <StatusCard />

      <section className="space-y-3">
        <div className="label">仓库</div>
        <label className={field}>
          <span className="text-[13px] font-medium">Git 仓库地址</span>
          <input className="field" value={url} spellCheck={false} placeholder="git@github.com:you/your-vault.git" onChange={(e) => setUrl(e.target.value)} />
          <span className={hint}>请使用私有仓库。Mindroot 会复用现有的 Git 凭据（SSH 密钥，或通过 <code>gh auth setup-git</code> 配置的 HTTPS 登录）。</span>
        </label>
        <label className={field}>
          <span className="text-[13px] font-medium">分支</span>
          <input className="field" style={{ maxWidth: 200 }} value={branch} spellCheck={false} onChange={(e) => setBranch(e.target.value)} />
        </label>
        {formError && <p className="text-[12.5px] text-danger" role="alert">{formError}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="btn primary" disabled={busy || !url.trim() || !isValidRemote(url) || (connected && !dirty)} onClick={connect}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <GitBranch size={15} />} {connected ? '保存并同步' : '连接并同步'}
          </button>
          {connected && (
            <>
              <button className="btn bordered" disabled={s.phase === 'syncing'} onClick={() => void c.sync('manual')}>
                <RefreshCw size={15} className={s.phase === 'syncing' ? 'animate-spin' : ''} /> 立即同步
              </button>
              <button className="btn" onClick={() => void c.disconnect()}><Unplug size={15} /> 关闭</button>
            </>
          )}
        </div>
        {s.vaultPath && <p className={hint}>思维导图存放在 <code className="break-all">{s.vaultPath}</code></p>}
      </section>

      <section className="space-y-3">
        <div className="label">自动同步</div>
        <label className="flex items-center justify-between gap-4 text-[13px]">
          <span>定时同步</span>
          <select className="field" style={{ width: 'auto', padding: '4px 8px' }} value={s.settings.intervalMin} disabled={!connected} onChange={(e) => void c.saveSettings({ intervalMin: Number(e.target.value) })}>
            <option value={0}>从不</option>
            <option value={1}>每分钟</option>
            <option value={5}>每 5 分钟</option>
            <option value={15}>每 15 分钟</option>
            <option value={30}>每 30 分钟</option>
          </select>
        </label>
        <Check_ label="停止编辑约 30 秒后同步" checked={s.settings.onChange} disabled={!connected} onChange={(v) => void c.saveSettings({ onChange: v })} />
        <Check_ label="关闭 Mindroot 时同步" checked={s.settings.onQuit} disabled={!connected} onChange={(v) => void c.saveSettings({ onQuit: v })} />
        <p className={hint}>两台设备可以同时编辑同一张思维导图。Mindroot 会逐个节点合并更改。如果两台设备修改了同一处文本，将保留较新的编辑并显示提示。每次同步都会留下 Git 提交记录，可以回溯更改。</p>
      </section>
    </div>
  )
}

function Check_({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange(v: boolean): void }) {
  return (
    <label className={`flex cursor-pointer items-center gap-2.5 text-[13px] ${disabled ? 'opacity-50' : ''}`}>
      <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

function StatusCard() {
  const s = useSync()
  const r = s.lastResult
  let icon = <CloudOff size={18} className="text-muted" />
  let title = '未连接'
  let body = '连接私有 Git 仓库，即可备份思维导图并在多台电脑上使用。'
  if (s.phase === 'syncing') {
    icon = <Loader2 size={18} className="animate-spin text-accent" />
    title = '同步中…'
    body = '正在连接仓库。'
  } else if (s.phase === 'error') {
    icon = <AlertTriangle size={18} className="text-danger" />
    title = '上次同步失败'
    body = s.error ?? '未知错误'
  } else if (s.phase === 'idle') {
    icon = <Check size={18} className="text-accent" />
    title = s.lastSyncAt ? `${ago(s.lastSyncAt)}已同步` : '已连接'
    body = r
      ? [r.pulled ? '已接收更改' : null, r.pushed ? '已发送更改' : null, r.merged ? `已合并 ${r.merged} 张思维导图` : null].filter(Boolean).join('，') || '内容已是最新。'
      : '正在等待首次同步。'
  }
  return (
    <div className="flex gap-3 rounded-xl border border-line bg-hover p-3.5" style={s.phase === 'error' ? { borderColor: 'var(--danger)' } : undefined} aria-live="polite">
      <div className="mt-0.5 shrink-0">{icon}</div>
      <div className="min-w-0">
        <div className="text-[13.5px] font-semibold">{title}</div>
        <p className="text-[12.5px] leading-snug text-muted">{body}</p>
      </div>
    </div>
  )
}
