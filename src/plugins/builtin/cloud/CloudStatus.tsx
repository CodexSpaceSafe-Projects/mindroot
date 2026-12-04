import { AlertTriangle, Check, Loader2, LogIn } from 'lucide-react'
import { ui } from '../../../state/ui'
import { ago } from '../../../ui/time'
import { useCloud } from './state'

/** Small chip in the header. Click to open the cloud sync settings. */
export function CloudStatus() {
  const { phase, lastSyncAt, error } = useCloud()
  if (phase === 'off') return null
  const base = 'btn gap-1.5 text-[12px]'
  const open = () => ui.setSettings(true, 'mindroot.cloud')
  if (phase === 'syncing')
    return <button className={base} onClick={open} title="Syncing with the cloud"><Loader2 size={14} className="animate-spin" /> <span className="hidden md:inline">Syncing…</span></button>
  if (phase === 'signed-out')
    return <button className={`${base} text-danger`} onClick={open} title={error ?? 'Sign in to keep syncing'}><LogIn size={14} /> <span className="hidden md:inline">Sign in</span></button>
  if (phase === 'error')
    return <button className={`${base} text-danger`} onClick={open} title={error ?? 'Sync failed'}><AlertTriangle size={14} /> <span className="hidden md:inline">Sync problem</span></button>
  return <button className={`${base} text-muted`} onClick={open} title="Synced with the cloud"><Check size={14} /> <span className="hidden md:inline">{lastSyncAt ? `Synced ${ago(lastSyncAt)}` : 'Connected'}</span></button>
}
