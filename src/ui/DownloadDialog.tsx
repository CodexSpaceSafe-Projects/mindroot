import { useEffect, useState } from 'react'
import { Check, Copy, Download, ExternalLink, X } from 'lucide-react'
import { installSteps, OS_NAMES, primaryDownload, RELEASES_URL, type Arch, type DesktopOs, type InstallerRelease } from '../core/download'
import { latestInstallerRelease, visitorArch, visitorOs } from '../io/release'
import { ui, useUi } from '../state/ui'
import { Modal } from './Overlays'

const TABS: DesktopOs[] = ['mac', 'windows', 'linux']

/** Web version only: the installer for this computer, the other installers, and how to install an unsigned app. */
export function DownloadDialog() {
  const open = useUi((s) => s.downloadOpen)
  if (!open) return null
  return <DownloadBody />
}

function DownloadBody() {
  const close = () => ui.setDownload(false)
  const currentDesktop = visitorOs === 'mac' || visitorOs === 'windows' || visitorOs === 'linux' ? visitorOs : undefined
  const [selectedTab, setTab] = useState<DesktopOs>(currentDesktop ?? 'mac')
  const [arch, setArch] = useState<Arch>('unknown')
  const [release, setRelease] = useState<InstallerRelease | null>()
  useEffect(() => {
    let live = true
    void visitorArch().then((a) => live && setArch(a))
    void latestInstallerRelease().then((r) => live && setRelease(r))
    return () => { live = false }
  }, [])

  const list = release?.installers ?? []
  const tabs = TABS.filter((os) => list.some((d) => d.os === os))
  const tab = release ? (tabs.includes(selectedTab) ? selectedTab : tabs[0]) : undefined
  // The large button is reserved for an installer that fits this computer.
  const main = tab === visitorOs ? primaryDownload(list, visitorOs, arch) : null
  const files = list.filter((d) => d.os === tab)
  const others = main ? files.filter((d) => d.id !== main.id) : files
  const noBuild = tab === 'linux' && visitorOs === 'linux' && arch === 'arm'

  return (
    <Modal onClose={close} label="下载桌面版" width={600} top="7vh">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <div>
          <h2 className="text-[15px] font-semibold">下载 Mindroot 桌面版</h2>
          <p className="text-[12.5px] text-muted">{release ? `版本 ${release.version} · 免费开源` : '免费开源'}</p>
        </div>
        <button className="btn icon" aria-label="关闭" onClick={close}><X size={16} /></button>
      </div>

      <div className="max-h-[74vh] overflow-y-auto p-5">
        <p className="mb-4 text-[13px] text-muted" style={{ textWrap: 'pretty' }}>
          桌面版把导图以普通文件保存到磁盘，并提供 Git 同步、跨应用的快速记录以及兼容多种服务的 AI 助手。
        </p>

        {release === undefined && <p role="status" className="text-[12.5px] text-muted">正在查询安装包…</p>}
        {release === null && <p className="text-[12.5px] text-muted">请前往发行页面查看可用的安装包，或继续使用网页版。</p>}
        {release && currentDesktop && !tabs.includes(currentDesktop) && (
          <p className="mb-3 text-[12.5px] text-muted">当前版本提供 {tabs.map((os) => OS_NAMES[os]).join('、')} 安装包。你也可以继续使用网页版。</p>
        )}

        {tab && <div className="seg mb-4" role="tablist" aria-label="操作系统">
          {tabs.map((os) => (
            <button key={os} role="tab" aria-selected={tab === os} className={tab === os ? 'on' : ''} onClick={() => setTab(os)}>
              {OS_NAMES[os]}{os === visitorOs ? ' · 当前系统' : ''}
            </button>
          ))}
        </div>}

        {!currentDesktop && tab === 'mac' && (
          <p className="mb-3 text-[12.5px] text-muted" data-testid="download-unknown">
            {visitorOs === 'mobile'
              ? 'Mindroot 暂无手机或平板应用。请在电脑上打开此页安装，或先下载安装文件备用。'
              : '当前系统暂无安装程序。可在上方选择其他操作系统，下载对应的安装文件。'}
          </p>
        )}

        {main && (
          <a className="btn primary mb-2 w-full justify-center" style={{ height: 46, fontSize: 14 }} href={main.url} download data-testid="download-main">
            <Download size={17} /> 下载 {OS_NAMES[main.os]} 版 <span className="opacity-80">· {main.label}</span>
          </a>
        )}
        {main && <p className="mb-3 text-center text-[12px] text-muted">{main.file}</p>}
        {noBuild && (
          <p className="mb-3 text-[12.5px] text-muted" data-testid="download-nobuild">
            目前暂无适用于 ARM 架构的 Linux 安装包。下方文件适用于 x86-64 架构，你也可以通过源代码自行构建。
          </p>
        )}

        {tab && <div className="mb-5 space-y-1.5" aria-label={`${OS_NAMES[tab]} 的${main ? '其他文件' : '安装文件'}`} role="group">
          {main && others.length > 0 && <div className="label mb-1.5">{OS_NAMES[tab]} 的其他文件</div>}
          {others.map((d) => (
            <a key={d.id} href={d.url} download data-testid={`download-${d.id}`}
              className="flex items-center gap-3 rounded-xl border border-line px-3 py-2 text-[13px] transition-colors hover:bg-hover">
              <Download size={15} className="shrink-0 text-muted" />
              <span className="min-w-0 flex-1">
                <span className="font-medium">{d.label}</span>
                <span className="block truncate text-[12px] text-muted">{d.detail}</span>
              </span>
            </a>
          ))}
        </div>}

        {tab && (
          <>
            <div className="label mb-2">{OS_NAMES[tab]} 安装方法</div>
            <ol className="space-y-2.5 text-[13px]" data-testid="install-steps">
              {installSteps(tab).map((s, i) => (
                <li key={i} className="flex gap-3">
                  <span className="mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full bg-hover text-[11px] font-semibold text-muted">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <span style={{ textWrap: 'pretty' }}>{s.text}</span>
                    {s.code && <CodeLine code={s.code} />}
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-[12.5px] text-muted" style={{ textWrap: 'pretty' }}>
              项目目前没有代码签名证书，因为证书需要每年付费，所以系统可能会弹出安全提示。源代码公开，每个安装程序均由 GitHub 从源代码构建。
            </p>
          </>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-2.5 text-[12.5px] text-muted">
        <span>浏览器中的导图会继续保存在这里。可以先导出，再导入桌面版。</span>
        <a className="inline-flex shrink-0 items-center gap-1 font-medium text-accent hover:underline" href={RELEASES_URL} target="_blank" rel="noreferrer">
          所有文件和发布说明 <ExternalLink size={12} />
        </a>
      </div>
    </Modal>
  )
}

function CodeLine({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch { /* no clipboard access: the user selects the text */ }
  }
  return (
    <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-line bg-hover py-1 pl-2.5 pr-1">
      <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[12px]" dir="ltr">{code}</code>
      <button className="btn icon shrink-0" style={{ width: 26, height: 26 }} aria-label={copied ? '已复制' : '复制命令'} onClick={() => void copy()}>
        {copied ? <Check size={14} /> : <Copy size={14} />}
      </button>
    </div>
  )
}
