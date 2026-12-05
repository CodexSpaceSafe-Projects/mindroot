import { useEffect, useState } from 'react'
import { AlertTriangle, Check, Cloud, CloudOff, CreditCard, KeyRound, Loader2, LogIn, LogOut, Mail, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import { askConfirm } from '../../../state/ui'
import { useLibrary } from '../../../state/library'
import { ago } from '../../../ui/time'
import { getCloudController } from './controller'
import { formatBytes, formatLimit, formatPlan, percent } from './format'
import { DEFAULT_SERVER, parseLinkToken, useCloud } from './state'

const field = 'flex flex-col gap-1.5'
const hint = 'text-[12px] leading-snug text-muted'

export function CloudPanel() {
  const s = useCloud()
  const c = getCloudController()
  if (!s.loaded || !c) return <Loader2 className="animate-spin text-muted" aria-label="加载中" />

  const signedIn = s.user !== null && s.phase !== 'signed-out' && s.settings.enabled
  return (
    <div className="space-y-6">
      <StatusCard />
      {signedIn ? <Account /> : <SignIn />}
      <p className={hint}>
        云同步会将思维导图保存在 Mindroot 服务器上，方便你在各台设备上使用。服务器可以读取导图内容。如果希望导图只保存在自己的电脑上，可以使用 Git 同步或仅保存在本机。
      </p>
    </div>
  )
}

function StatusCard() {
  const s = useCloud()
  const r = s.lastResult
  let icon = <CloudOff size={18} className="text-muted" />
  let title = '未登录'
  let body = '登录后可在手机、平板和电脑之间同步思维导图。未登录时仍可在本机使用。'
  let danger = false
  if (s.phase === 'signed-out') {
    icon = <LogIn size={18} className="text-danger" />
    title = '请重新登录'
    body = s.error ?? '登录已过期。请重新登录以继续同步。本机内容未更改。'
    danger = true
  } else if (s.phase === 'syncing') {
    icon = <Loader2 size={18} className="animate-spin text-accent" />
    title = '同步中…'
    body = '正在连接服务器。'
  } else if (s.phase === 'error') {
    icon = <AlertTriangle size={18} className="text-danger" />
    title = '上次同步失败'
    body = s.error ?? '未知错误'
    danger = true
  } else if (s.phase === 'idle') {
    icon = <Check size={18} className="text-accent" />
    title = s.lastSyncAt ? `${ago(s.lastSyncAt)}已同步` : '已连接'
    body = r
      ? [r.pulled ? '已接收更改' : null, r.pushed ? '已发送更改' : null, r.merged ? `已合并 ${r.merged} 张思维导图` : null].filter(Boolean).join('，') || '内容已是最新。'
      : '正在等待首次同步。'
  }
  return (
    <div className="flex gap-3 rounded-xl border border-line bg-hover p-3.5" style={danger ? { borderColor: 'var(--danger)' } : undefined} aria-live="polite">
      <div className="mt-0.5 shrink-0">{icon}</div>
      <div className="min-w-0">
        <div className="text-[13.5px] font-semibold">{title}</div>
        <p className="text-[12.5px] leading-snug text-muted">{body}</p>
      </div>
    </div>
  )
}

function SignIn() {
  const s = useCloud()
  const c = getCloudController()!
  const [email, setEmail] = useState('')
  const [pasted, setPasted] = useState('')
  const [server, setServer] = useState(s.settings.serverUrl)
  const [serverError, setServerError] = useState<string | null>(null)
  const token = parseLinkToken(pasted)

  const saveServer = async () => {
    const v = server.trim().replace(/\/+$/, '')
    if (!/^https:\/\/[^\s/]+(:\d+)?$/i.test(v) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(v)) {
      return setServerError('请输入形如 https://sync.example.org 的地址。只有本地主机可以使用 HTTP。')
    }
    setServerError(null)
    await c.saveSettings({ serverUrl: v })
  }

  return (
    <div className="space-y-6">
      {s.linkSentTo ? (
        <section className="space-y-3" aria-labelledby="cloud-link-title">
          <div className="label" id="cloud-link-title">查看邮箱</div>
          <p className="text-[13px]">登录链接已发送至 <b className="break-all">{s.linkSentTo}</b>。链接仅可使用一次，15 分钟后失效。</p>
          <p className={hint}>在此浏览器中打开链接即可登录。使用桌面版时，请从邮件中复制链接并粘贴到这里。</p>
          <label className={field}>
            <span className="text-[13px] font-medium">登录链接</span>
            <input className="field" value={pasted} spellCheck={false} autoComplete="off" placeholder="https://mindroot.app/app/#/auth/…" onChange={(e) => setPasted(e.target.value)} />
          </label>
          {pasted.trim() && !token && <p className="text-[12.5px] text-danger" role="alert">无法识别此登录链接，请从邮件中复制完整链接。</p>}
          {s.authError && <p className="text-[12.5px] text-danger" role="alert">{s.authError}</p>}
          <div className="flex flex-wrap gap-2">
            <button className="btn primary" disabled={s.busy || !token} onClick={() => token && void c.signInWithLink(token)}>
              {s.busy ? <Loader2 size={15} className="animate-spin" /> : <LogIn size={15} />} 登录
            </button>
            <button className="btn" disabled={s.busy} onClick={() => { useCloud.setState({ linkSentTo: null, authError: null }); setPasted('') }}>使用其他邮箱</button>
          </div>
        </section>
      ) : (
        <section className="space-y-3">
          <div className="label">登录</div>
          <form className="space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); void c.requestLink(email) }}>
            <label className={field}>
              <span className="text-[13px] font-medium">邮箱</span>
              <input className="field" type="email" value={email} autoComplete="email" inputMode="email" spellCheck={false} placeholder="you@example.com" onChange={(e) => setEmail(e.target.value)} />
              <span className={hint}>我们会通过邮件发送登录链接。首次登录时会创建账号，无需设置密码。</span>
            </label>
            {s.authError && <p className="text-[12.5px] text-danger" role="alert">{s.authError}</p>}
            <button className="btn primary" type="submit" disabled={s.busy || !email.trim()}>
              {s.busy ? <Loader2 size={15} className="animate-spin" /> : <Mail size={15} />} 发送登录链接
            </button>
          </form>
          {c.passkeysAvailable && (
            <div className="space-y-2 border-t border-line pt-4">
              <button className="btn bordered" disabled={s.busy} onClick={() => void c.signInWithPasskey()}>
                <KeyRound size={15} /> 使用通行密钥登录
              </button>
              <p className={hint}>向账号添加通行密钥后，可以使用本机的指纹、人脸或屏幕锁登录。</p>
            </div>
          )}
        </section>
      )}

      <details className="group rounded-xl border border-line p-3.5">
        <summary className="cursor-pointer select-none text-[13px] font-medium">高级选项：使用其他服务器</summary>
        <div className="mt-3 space-y-3">
          <label className={field}>
            <span className="text-[13px] font-medium">服务器地址</span>
            <input className="field" value={server} spellCheck={false} placeholder={DEFAULT_SERVER} onChange={(e) => setServer(e.target.value)} />
            <span className={hint}>Mindroot 的服务器地址为 {DEFAULT_SERVER}。仅在你的组织自行部署了 Mindroot 服务器时更改此地址。更改地址会让本机退出云同步，因为登录凭据仅对原服务器有效。</span>
          </label>
          {serverError && <p className="text-[12.5px] text-danger" role="alert">{serverError}</p>}
          <button className="btn bordered" disabled={server.trim().replace(/\/+$/, '') === s.settings.serverUrl} onClick={() => void saveServer()}>保存地址</button>
        </div>
      </details>
    </div>
  )
}

function Account() {
  const s = useCloud()
  const c = getCloudController()!
  const items = useLibrary((l) => l.items)
  const user = s.user!
  const syncing = s.phase === 'syncing'
  const titleOf = (id: string) => items.find((m) => m.id === id)?.title || '未命名思维导图'
  const failed = s.lastResult?.failed ?? []

  const signOut = async () => {
    const ok = await askConfirm({ title: '退出云同步？', body: '思维导图仍保存在本机和服务器上。重新登录后，本机才会继续同步。', confirmLabel: '退出登录' })
    if (ok) await c.signOut()
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="label">账号</div>
        <div className="flex items-center gap-3 rounded-xl border border-line p-3.5">
          <Cloud size={18} className="shrink-0 text-accent" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px] font-semibold" title={user.email}>{user.email}</div>
            <div className="text-[12.5px] text-muted">{formatPlan(user.plan)}</div>
          </div>
        </div>
        <div className="space-y-3">
          <Meter label="存储空间" used={user.usage.bytes} limit={user.usage.storageBytes} unlimited={user.usage.unlimited} fmt={formatBytes} />
          <Meter label="思维导图" used={user.usage.maps} limit={user.usage.maxMaps} unlimited={user.usage.unlimited} fmt={(n) => String(n)} />
        </div>
        {user.billing?.enabled && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3">
            <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-muted">
              {user.plan === 'free' ? '付费套餐可以存储更多思维导图和图片。' : '你正在使用付费套餐。可在付款页面更改或取消套餐，也可查看发票。'}
            </p>
            {user.plan === 'free' ? (
              <button className="btn primary" disabled={s.busy} onClick={() => void c.upgrade()}><Sparkles size={15} /> 升级</button>
            ) : (
              <button className="btn bordered" disabled={s.busy} onClick={() => void c.managePlan()}><CreditCard size={15} /> 管理套餐</button>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button className="btn bordered" disabled={syncing} onClick={() => void c.sync('manual')}>
            <RefreshCw size={15} className={syncing ? 'animate-spin' : ''} /> 立即同步
          </button>
          <button className="btn" disabled={s.busy || syncing} onClick={() => void signOut()}><LogOut size={15} /> 退出登录</button>
        </div>
      </section>

      {failed.length > 0 && (
        <section className="space-y-2" aria-labelledby="cloud-failed-title">
          <div className="label" id="cloud-failed-title">同步失败</div>
          <ul className="space-y-1.5">
            {failed.map((f) => (
              <li key={f.id} className="rounded-lg border border-[var(--danger)] px-3 py-2 text-[12.5px]">
                <span className="font-medium">{titleOf(f.id)}</span>
                <span className="text-muted"> — {f.error}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Passkeys />

      <section className="space-y-3">
        <div className="label">自动同步</div>
        <label className="flex items-center justify-between gap-4 text-[13px]">
          <span>定时同步</span>
          <select className="field" style={{ width: 'auto', padding: '4px 8px' }} value={s.settings.intervalMin} onChange={(e) => void c.saveSettings({ intervalMin: Number(e.target.value) })}>
            <option value={0}>从不</option>
            <option value={1}>每分钟</option>
            <option value={5}>每 5 分钟</option>
            <option value={15}>每 15 分钟</option>
            <option value={30}>每 30 分钟</option>
          </select>
        </label>
        <Check_ label="停止编辑约 30 秒后同步" checked={s.settings.onChange} onChange={(v) => void c.saveSettings({ onChange: v })} />
        <Check_ label="关闭 Mindroot 时同步" checked={s.settings.onQuit} onChange={(v) => void c.saveSettings({ onQuit: v })} />
        <p className={hint}>两台设备可以同时编辑同一张思维导图，也可以离线编辑。Mindroot 会逐个节点合并更改。如果两台设备修改了同一处文本，将保留较新的编辑并显示提示。如果一台设备删除了另一台设备编辑过的思维导图，该导图会被保留。</p>
      </section>
    </div>
  )
}

function Passkeys() {
  const s = useCloud()
  const c = getCloudController()!
  const [name, setName] = useState('')
  useEffect(() => void c.refreshPasskeys(), [c])
  return (
    <section className="space-y-3" aria-labelledby="cloud-passkeys-title">
      <div className="label" id="cloud-passkeys-title">通行密钥</div>
      {s.passkeys.length > 0 ? (
        <ul className="space-y-1.5">
          {s.passkeys.map((p) => (
            <li key={p.id} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2 text-[13px]">
              <KeyRound size={15} className="shrink-0 text-accent" />
              <span className="min-w-0 flex-1 truncate" title={p.name}>{p.name}</span>
              <span className="shrink-0 text-[12px] text-muted">{ago(Date.parse(p.createdAt))}</span>
              <button className="btn icon shrink-0" style={{ width: 28, height: 28 }} aria-label={`移除通行密钥「${p.name}」`} disabled={s.busy} onClick={() => void c.removePasskey(p.id, p.name)}><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={hint}>还没有通行密钥。添加后，可使用设备的指纹、人脸或屏幕锁登录，无需等待邮件。</p>
      )}
      {c.passkeysAvailable ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void c.addPasskey(name).then(() => setName('')) }}>
          <label className={`${field} min-w-[10rem] flex-1`}>
            <span className="text-[13px] font-medium">通行密钥名称</span>
            <input className="field" value={name} maxLength={80} placeholder="本机" onChange={(e) => setName(e.target.value)} />
          </label>
          <button className="btn bordered" type="submit" disabled={s.busy}>
            {s.busy ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />} 添加通行密钥
          </button>
        </form>
      ) : (
        <p className={hint}>可在 Mindroot 网页版添加通行密钥。此应用使用邮件链接登录。</p>
      )}
    </section>
  )
}

function Meter({ label, used, limit, unlimited, fmt }: { label: string; used: number; limit: number; unlimited?: boolean; fmt: (n: number) => string }) {
  const pct = percent(used, limit, unlimited)
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-[12.5px]">
        <span className="font-medium">{label}</span>
        <span className="text-muted">
          {pct >= 90 && <span className="mr-2 font-medium text-danger">即将用完</span>}
          {fmt(used)} / {formatLimit(limit, fmt, unlimited)}
        </span>
      </div>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-1.5 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full transition-[width]" style={{ width: `${pct}%`, background: pct >= 90 ? 'var(--danger)' : 'var(--accent)' }} />
      </div>
    </div>
  )
}

function Check_({ label, checked, onChange }: { label: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-[13px]">
      <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}
