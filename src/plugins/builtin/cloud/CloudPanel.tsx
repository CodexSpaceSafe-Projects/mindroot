import { useEffect, useState } from 'react'
import { AlertTriangle, Check, Cloud, CloudOff, CreditCard, KeyRound, Loader2, LogIn, LogOut, Mail, RefreshCw, Sparkles, Trash2 } from 'lucide-react'
import { askConfirm } from '../../../state/ui'
import { useLibrary } from '../../../state/library'
import { ago } from '../../../ui/time'
import { getCloudController } from './controller'
import { formatBytes, formatLimit, percent } from './format'
import { DEFAULT_SERVER, parseLinkToken, useCloud } from './state'

const field = 'flex flex-col gap-1.5'
const hint = 'text-[12px] leading-snug text-muted'

export function CloudPanel() {
  const s = useCloud()
  const c = getCloudController()
  if (!s.loaded || !c) return <Loader2 className="animate-spin text-muted" aria-label="Loading" />

  const signedIn = s.user !== null && s.phase !== 'signed-out' && s.settings.enabled
  return (
    <div className="space-y-6">
      <StatusCard />
      {signedIn ? <Account /> : <SignIn />}
      <p className={hint}>
        Cloud sync keeps your maps on the Mindroot server, so you can use them on every device. The server can read them. If you want your maps only on your own computers, use Git sync, or keep the maps on this device.
      </p>
    </div>
  )
}

function StatusCard() {
  const s = useCloud()
  const r = s.lastResult
  let icon = <CloudOff size={18} className="text-muted" />
  let title = 'Not signed in'
  let body = 'Sign in to keep your maps in step on your phone, your tablet and your computers. Your maps still work without it.'
  let danger = false
  if (s.phase === 'signed-out') {
    icon = <LogIn size={18} className="text-danger" />
    title = 'Sign in again'
    body = s.error ?? 'Your session ended. Sign in to go on syncing. Nothing on this device was changed.'
    danger = true
  } else if (s.phase === 'syncing') {
    icon = <Loader2 size={18} className="animate-spin text-accent" />
    title = 'Syncing…'
    body = 'Talking to the server.'
  } else if (s.phase === 'error') {
    icon = <AlertTriangle size={18} className="text-danger" />
    title = 'Last sync failed'
    body = s.error ?? 'Unknown error'
    danger = true
  } else if (s.phase === 'idle') {
    icon = <Check size={18} className="text-accent" />
    title = s.lastSyncAt ? `Synced ${ago(s.lastSyncAt)}` : 'Connected'
    body = r
      ? [r.pulled ? 'Received changes' : null, r.pushed ? 'sent changes' : null, r.merged ? `merged ${r.merged} map${r.merged > 1 ? 's' : ''}` : null].filter(Boolean).join(', ').replace(/^./, (ch) => ch.toUpperCase()) || 'Everything is up to date.'
      : 'Waiting for the first sync.'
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
      return setServerError('Enter the address like https://sync.example.org (plain http works for localhost only).')
    }
    setServerError(null)
    await c.saveSettings({ serverUrl: v })
  }

  return (
    <div className="space-y-6">
      {s.linkSentTo ? (
        <section className="space-y-3" aria-labelledby="cloud-link-title">
          <div className="label" id="cloud-link-title">Check your email</div>
          <p className="text-[13px]">We sent a sign-in link to <b className="break-all">{s.linkSentTo}</b>. It works one time and expires in 15 minutes.</p>
          <p className={hint}>Open the link in this browser to sign in. In the desktop app, copy the link from the email and paste it here.</p>
          <label className={field}>
            <span className="text-[13px] font-medium">Sign-in link</span>
            <input className="field" value={pasted} spellCheck={false} autoComplete="off" placeholder="https://mindroot.app/app/#/auth/…" onChange={(e) => setPasted(e.target.value)} />
          </label>
          {pasted.trim() && !token && <p className="text-[12.5px] text-danger" role="alert">This does not look like a sign-in link. Copy the whole link from the email.</p>}
          {s.authError && <p className="text-[12.5px] text-danger" role="alert">{s.authError}</p>}
          <div className="flex flex-wrap gap-2">
            <button className="btn primary" disabled={s.busy || !token} onClick={() => token && void c.signInWithLink(token)}>
              {s.busy ? <Loader2 size={15} className="animate-spin" /> : <LogIn size={15} />} Sign in
            </button>
            <button className="btn" disabled={s.busy} onClick={() => { useCloud.setState({ linkSentTo: null, authError: null }); setPasted('') }}>Use another email</button>
          </div>
        </section>
      ) : (
        <section className="space-y-3">
          <div className="label">Sign in</div>
          <form className="space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); void c.requestLink(email) }}>
            <label className={field}>
              <span className="text-[13px] font-medium">Email</span>
              <input className="field" type="email" value={email} autoComplete="email" inputMode="email" spellCheck={false} placeholder="you@example.com" onChange={(e) => setEmail(e.target.value)} />
              <span className={hint}>We email you a link. No password to remember. A new account is made the first time.</span>
            </label>
            {s.authError && <p className="text-[12.5px] text-danger" role="alert">{s.authError}</p>}
            <button className="btn primary" type="submit" disabled={s.busy || !email.trim()}>
              {s.busy ? <Loader2 size={15} className="animate-spin" /> : <Mail size={15} />} Send sign-in link
            </button>
          </form>
          {c.passkeysAvailable && (
            <div className="space-y-2 border-t border-line pt-4">
              <button className="btn bordered" disabled={s.busy} onClick={() => void c.signInWithPasskey()}>
                <KeyRound size={15} /> Sign in with a passkey
              </button>
              <p className={hint}>Use the fingerprint, face or screen lock of this device. It works once you have added a passkey to your account.</p>
            </div>
          )}
        </section>
      )}

      <details className="group rounded-xl border border-line p-3.5">
        <summary className="cursor-pointer select-none text-[13px] font-medium">Advanced: use another server</summary>
        <div className="mt-3 space-y-3">
          <label className={field}>
            <span className="text-[13px] font-medium">Server address</span>
            <input className="field" value={server} spellCheck={false} placeholder={DEFAULT_SERVER} onChange={(e) => setServer(e.target.value)} />
            <span className={hint}>The Mindroot server is {DEFAULT_SERVER}. Only change this if your organisation runs its own Mindroot server. Changing the address signs this device out of cloud sync: a sign-in belongs to one server.</span>
          </label>
          {serverError && <p className="text-[12.5px] text-danger" role="alert">{serverError}</p>}
          <button className="btn bordered" disabled={server.trim().replace(/\/+$/, '') === s.settings.serverUrl} onClick={() => void saveServer()}>Save address</button>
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
  const titleOf = (id: string) => items.find((m) => m.id === id)?.title || 'Untitled map'
  const failed = s.lastResult?.failed ?? []

  const signOut = async () => {
    const ok = await askConfirm({ title: 'Sign out of cloud sync?', body: 'Your maps stay on this device and on the server. This device stops syncing until you sign in again.', confirmLabel: 'Sign out' })
    if (ok) await c.signOut()
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="label">Account</div>
        <div className="flex items-center gap-3 rounded-xl border border-line p-3.5">
          <Cloud size={18} className="shrink-0 text-accent" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px] font-semibold" title={user.email}>{user.email}</div>
            <div className="text-[12.5px] text-muted">{user.plan.charAt(0).toUpperCase() + user.plan.slice(1)} plan</div>
          </div>
        </div>
        <div className="space-y-3">
          <Meter label="Storage" used={user.usage.bytes} limit={user.usage.storageBytes} unlimited={user.usage.unlimited} fmt={formatBytes} />
          <Meter label="Maps" used={user.usage.maps} limit={user.usage.maxMaps} unlimited={user.usage.unlimited} fmt={(n) => String(n)} />
        </div>
        {user.billing?.enabled && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-3">
            <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-muted">
              {user.plan === 'free' ? 'The paid plan has much more room for maps and images.' : 'You are on the paid plan. Change or cancel it, or see your invoices, on the payment page.'}
            </p>
            {user.plan === 'free' ? (
              <button className="btn primary" disabled={s.busy} onClick={() => void c.upgrade()}><Sparkles size={15} /> Upgrade</button>
            ) : (
              <button className="btn bordered" disabled={s.busy} onClick={() => void c.managePlan()}><CreditCard size={15} /> Manage plan</button>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button className="btn bordered" disabled={syncing} onClick={() => void c.sync('manual')}>
            <RefreshCw size={15} className={syncing ? 'animate-spin' : ''} /> Sync now
          </button>
          <button className="btn" disabled={s.busy || syncing} onClick={() => void signOut()}><LogOut size={15} /> Sign out</button>
        </div>
      </section>

      {failed.length > 0 && (
        <section className="space-y-2" aria-labelledby="cloud-failed-title">
          <div className="label" id="cloud-failed-title">Could not sync</div>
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
        <div className="label">Automatic sync</div>
        <label className="flex items-center justify-between gap-4 text-[13px]">
          <span>Sync on a timer</span>
          <select className="field" style={{ width: 'auto', padding: '4px 8px' }} value={s.settings.intervalMin} onChange={(e) => void c.saveSettings({ intervalMin: Number(e.target.value) })}>
            <option value={0}>Never</option>
            <option value={1}>Every minute</option>
            <option value={5}>Every 5 minutes</option>
            <option value={15}>Every 15 minutes</option>
            <option value={30}>Every 30 minutes</option>
          </select>
        </label>
        <Check_ label="Sync about 30 seconds after I stop editing" checked={s.settings.onChange} onChange={(v) => void c.saveSettings({ onChange: v })} />
        <Check_ label="Sync when I close Mindroot" checked={s.settings.onQuit} onChange={(v) => void c.saveSettings({ onQuit: v })} />
        <p className={hint}>Two devices can edit the same map, also without a network. Mindroot merges their changes idea by idea. If both change the same text, the newer edit wins and you see a message. If one device deletes a map that another one edited, the map stays.</p>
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
      <div className="label" id="cloud-passkeys-title">Passkeys</div>
      {s.passkeys.length > 0 ? (
        <ul className="space-y-1.5">
          {s.passkeys.map((p) => (
            <li key={p.id} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2 text-[13px]">
              <KeyRound size={15} className="shrink-0 text-accent" />
              <span className="min-w-0 flex-1 truncate" title={p.name}>{p.name}</span>
              <span className="shrink-0 text-[12px] text-muted">{ago(Date.parse(p.createdAt))}</span>
              <button className="btn icon shrink-0" style={{ width: 28, height: 28 }} aria-label={`Remove passkey ${p.name}`} disabled={s.busy} onClick={() => void c.removePasskey(p.id, p.name)}><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={hint}>No passkeys yet. A passkey signs you in with the fingerprint, face or screen lock of a device, with no email to wait for.</p>
      )}
      {c.passkeysAvailable ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void c.addPasskey(name).then(() => setName('')) }}>
          <label className={`${field} min-w-[10rem] flex-1`}>
            <span className="text-[13px] font-medium">Name for this passkey</span>
            <input className="field" value={name} maxLength={80} placeholder="This device" onChange={(e) => setName(e.target.value)} />
          </label>
          <button className="btn bordered" type="submit" disabled={s.busy}>
            {s.busy ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />} Add a passkey
          </button>
        </form>
      ) : (
        <p className={hint}>You can add a passkey in the web version of Mindroot. In this app, sign in with the email link.</p>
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
          {pct >= 90 && <span className="mr-2 font-medium text-danger">Almost full</span>}
          {fmt(used)} of {formatLimit(limit, fmt, unlimited)}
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
