import { detectArch, detectOs, LATEST_RELEASE_API, REPO_URL, parseInstallerRelease, type Arch, type InstallerRelease, type Os, type PlatformHints } from '../core/download'

const CACHE_KEY = `mr.release.assets:${REPO_URL}`

/**
 * The newest verified release and its installers. Cache the published asset names within this tab
 * so the landing page and the app can use the same links even if a later request fails.
 */
export async function latestInstallerRelease(timeoutMs = 4000): Promise<InstallerRelease | null> {
  try {
    const cached = sessionStorage.getItem(CACHE_KEY)
    if (cached) {
      const release = parseInstallerRelease(JSON.parse(cached))
      if (release) return release
    }
  } catch { /* storage is blocked or invalid: ask GitHub */ }
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), timeoutMs)
  try {
    const res = await fetch(LATEST_RELEASE_API, { signal: stop.signal, headers: { Accept: 'application/vnd.github+json' } })
    const release = res.ok ? parseInstallerRelease(await res.json()) : null
    if (!release) return null
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({
        tag_name: `v${release.version}`,
        assets: release.installers.map(({ file }) => ({ name: file })),
      }))
    } catch { /* not kept */ }
    return release
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

interface UaData {
  platform?: string
  mobile?: boolean
  getHighEntropyValues?: (hints: string[]) => Promise<{ architecture?: string }>
}

function hints(): PlatformHints {
  if (typeof navigator === 'undefined') return {}
  const ua = (navigator as Navigator & { userAgentData?: UaData }).userAgentData
  return { platform: navigator.platform, userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints, uaPlatform: ua?.platform, uaMobile: ua?.mobile }
}

/** The system of this computer, known at once. */
export const visitorOs: Os = detectOs(hints())

/** The processor type. Only Chromium browsers tell it, and only when asked. */
export async function visitorArch(): Promise<Arch> {
  const h = hints()
  try {
    const ua = (navigator as Navigator & { userAgentData?: UaData }).userAgentData
    const more = await ua?.getHighEntropyValues?.(['architecture'])
    if (more?.architecture) h.uaArch = more.architecture
  } catch { /* the browser refused: unknown */ }
  return detectArch(h)
}
