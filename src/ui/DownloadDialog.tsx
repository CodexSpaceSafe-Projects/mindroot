import { useState } from 'react'
import { Check, Copy, ExternalLink, X } from 'lucide-react'
import { installSteps, OS_NAMES, RELEASES_URL, UPSTREAM_RELEASES_URL, type DesktopOs } from '../core/download'
import { visitorOs } from '../io/release'
import { ui, useUi } from '../state/ui'
import { Modal } from './Overlays'

const TABS: DesktopOs[] = ['mac', 'windows', 'linux']

/** Web-only installation guidance. Release information opens on GitHub when requested. */
export function DownloadDialog() {
  const open = useUi((s) => s.downloadOpen)
  return open ? <DownloadBody /> : null
}

function DownloadBody() {
  const [tab, setTab] = useState<DesktopOs>(visitorOs === 'mac' || visitorOs === 'windows' || visitorOs === 'linux' ? visitorOs : 'mac')
  const releases = tab === 'mac' ? RELEASES_URL : UPSTREAM_RELEASES_URL

  return (
    <Modal onClose={() => ui.setDownload(false)} label="下载桌面版" width={600} top="7vh">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 className="text-[15px] font-semibold">下载 Mindroot 桌面版</h2>
        <button className="btn icon" aria-label="关闭" onClick={() => ui.setDownload(false)}><X size={16} /></button>
      </div>

      <div className="max-h-[74vh] overflow-y-auto p-5">
        <p className="mb-4 text-[13px] text-muted">桌面版将导图保存为本地文件，并提供跨应用快速记录和 AI 助手。</p>
        <div className="seg mb-4" role="tablist" aria-label="操作系统">
          {TABS.map((os) => (
            <button key={os} role="tab" aria-selected={tab === os} className={tab === os ? 'on' : ''} onClick={() => setTab(os)}>
              {OS_NAMES[os]}{os === visitorOs ? ' · 当前系统' : ''}
            </button>
          ))}
        </div>

        <a className="btn primary mb-2 w-full justify-center" href={releases} target="_blank" rel="noopener noreferrer">
          {tab === 'mac' ? '在 GitHub 查看 macOS 发行版本' : `在 GitHub 查看 ${OS_NAMES[tab]} 历史版本`} <ExternalLink size={15} />
        </a>
        <p className="mb-4 text-[12.5px] text-muted">
          {tab === 'mac' ? '配备 Apple 芯片的 Mac 请选 aarch64 安装包，配备 Intel 芯片的 Mac 请选 x64 安装包。' : '历史版本提供上游的安装包。'}
        </p>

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
      </div>

      <p className="border-t border-line px-5 py-2.5 text-[12.5px] text-muted">浏览器中的导图会继续保存在这里。可以先导出，再导入桌面版。</p>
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
