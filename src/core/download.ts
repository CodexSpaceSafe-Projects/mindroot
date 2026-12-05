// Desktop installer destinations and installation guidance.
// Pure: the browser facts come in as `PlatformHints`, so a test can give any computer.

export type Os = 'mac' | 'windows' | 'linux' | 'mobile' | 'unknown'
/** The systems that have an installer. */
export type DesktopOs = 'mac' | 'windows' | 'linux'

export interface PlatformHints {
  /** `navigator.platform`. */
  platform?: string
  /** `navigator.userAgent`. */
  userAgent?: string
  /** `navigator.maxTouchPoints`. An iPad says it is a Mac; a Mac has no touch screen. */
  maxTouchPoints?: number
  /** `navigator.userAgentData.platform` (Chromium browsers only). */
  uaPlatform?: string
  /** `navigator.userAgentData.mobile`. */
  uaMobile?: boolean
}

export function detectOs(h: PlatformHints): Os {
  const ua = h.userAgent ?? ''
  const p = `${h.uaPlatform ?? ''} ${h.platform ?? ''}`
  if (h.uaMobile || /Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return 'mobile'
  if (/Mac/i.test(p) || /Macintosh/i.test(ua)) return (h.maxTouchPoints ?? 0) > 1 ? 'mobile' : 'mac'
  if (/Win/i.test(p) || /Windows/i.test(ua)) return 'windows'
  if (/CrOS/i.test(ua) || /Chrom(e|ium) ?OS/i.test(p)) return 'unknown'
  if (/Linux|X11/i.test(p) || /Linux|X11/i.test(ua)) return 'linux'
  return 'unknown'
}

export const RELEASES_URL = 'https://github.com/CodexSpaceSafe-Projects/mindroot/releases'
export const UPSTREAM_RELEASES_URL = 'https://github.com/falhad/mindroot/releases'

export interface InstallStep {
  text: string
  /** A command to copy into a terminal. */
  code?: string
}

export const OS_NAMES: Record<DesktopOs, string> = { mac: 'macOS', windows: 'Windows', linux: 'Linux' }

/** The installers are not code-signed, so each system shows a warning the first time. The steps say what to do. */
export function installSteps(os: DesktopOs): InstallStep[] {
  if (os === 'mac') return [
    { text: '打开下载的 .dmg 文件，将 Mindroot 拖到「应用程序」文件夹。' },
    { text: '从「应用程序」打开 Mindroot。由于应用尚未签名，macOS 会显示警告。请关闭警告。' },
    { text: '打开「系统设置」→「隐私与安全性」，向下滚动，然后单击 Mindroot 旁的「仍要打开」。只需操作一次。' },
    { text: '如果 macOS 提示应用已损坏，或你想使用终端，请运行以下命令后重新打开应用。', code: 'xattr -dr com.apple.quarantine /Applications/Mindroot.app' },
  ]
  if (os === 'windows') return [
    { text: '打开下载的文件。' },
    { text: '安装程序尚未签名，Windows 会显示「Windows 已保护你的电脑」。单击「更多信息」，再单击「仍要运行」。' },
    { text: '按照安装程序的提示操作。安装完成后，可以在「开始」菜单中打开 Mindroot。' },
  ]
  return [
    { text: 'AppImage：为文件添加执行权限，然后运行。', code: 'chmod +x Mindroot_*.AppImage && ./Mindroot_*.AppImage' },
    { text: 'Debian、Ubuntu 和 Mint：安装 .deb 文件。', code: 'sudo apt install ./Mindroot_*.deb' },
    { text: 'Fedora 和 openSUSE：安装 .rpm 文件。', code: 'sudo rpm -i Mindroot-*.rpm' },
  ]
}
