import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2 } from 'lucide-react'
import { Modal } from '../../../ui/Overlays'
import { NoteBody } from '../../../ui/NoteFields'
import { MAX_SOURCE_CHARS } from './prompts'
import { updateSelectionError, type UpdateChange, type UpdatePlan } from './update'

export interface UpdateMapDialogProps {
  mapTitle: string
  branch: { id: string; text: string } | null
  model: string
  endpoint: string
  onAnalyze(scope: 'branch' | 'map', source: string, includeNotes: boolean, signal: AbortSignal): Promise<UpdatePlan>
  onApply(plan: UpdatePlan, checkedKeys: ReadonlySet<string>): void
  onClose(): void
}

const TITLE = 'AI 更新导图'
const CHANGE_LABELS = { create: '新增', update: '更新', delete: '删除' }
const removesContent = (change: UpdateChange) => change.kind === 'delete' || (change.kind === 'update_note' && change.notes === null)
const nodeName = (text: string) => text.trim() || '未命名节点'
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)

export function UpdateMapDialog({ mapTitle, branch, model, endpoint, onAnalyze, onApply, onClose }: UpdateMapDialogProps) {
  const id = useId()
  const [source, setSource] = useState('')
  const [scope, setScope] = useState<'branch' | 'map'>(branch ? 'branch' : 'map')
  const [includeNotes, setIncludeNotes] = useState(false)
  const [plan, setPlan] = useState<UpdatePlan | null>(null)
  const [checkedKeys, setCheckedKeys] = useState<ReadonlySet<string>>(() => new Set())
  const [analyzing, setAnalyzing] = useState(false)
  const [needsAnalysis, setNeedsAnalysis] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  const previewHeading = useRef<HTMLHeadingElement>(null)

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (!plan) return
    previewHeading.current?.scrollIntoView({ block: 'nearest' })
    previewHeading.current?.focus({ preventScroll: true })
  }, [plan])

  const close = () => {
    request.current?.abort()
    onClose()
  }

  const resetPreview = () => {
    setPlan(null)
    setCheckedKeys(new Set())
    setNeedsAnalysis(false)
    setError('')
  }

  const analyze = async () => {
    const text = source.trim()
    if (!text || request.current) return
    const pending = new AbortController()
    request.current = pending
    resetPreview()
    setAnalyzing(true)
    try {
      const result = await onAnalyze(scope, text, includeNotes, pending.signal)
      if (pending.signal.aborted) return
      setPlan(result)
      setCheckedKeys(new Set(result.changes.filter((change) => !removesContent(change)).map((change) => change.key)))
    } catch (reason) {
      if (!pending.signal.aborted) setError(errorText(reason))
    } finally {
      if (!pending.signal.aborted) {
        request.current = null
        setAnalyzing(false)
      }
    }
  }

  const toggle = (key: string, checked: boolean) => {
    setCheckedKeys((previous) => {
      const next = new Set(previous)
      if (checked) next.add(key)
      else next.delete(key)
      return next
    })
  }

  const chosen = plan?.changes.filter((change) => checkedKeys.has(change.key)) ?? []
  const selectionError = needsAnalysis ? null : updateSelectionError(chosen)
  const canApply = !analyzing && !needsAnalysis && chosen.length > 0 && !selectionError

  const apply = () => {
    if (!plan || !canApply) return
    try {
      onApply(plan, checkedKeys)
      onClose()
    } catch (reason) {
      setError(errorText(reason))
      setNeedsAnalysis(true)
    }
  }

  return createPortal(
    <Modal label={TITLE} width={700} top="5vh" onClose={close}>
      <div
        className="flex max-h-[90vh] flex-col supports-[height:100dvh]:max-h-[90dvh]"
        onCopy={(e) => e.stopPropagation()}
        onCut={(e) => e.stopPropagation()}
        onPaste={(e) => e.stopPropagation()}
      >
        <header className="shrink-0 border-b border-line px-5 py-3.5">
          <h2 className="text-[15px] font-semibold">{TITLE}</h2>
          <p className="mt-0.5 break-words text-[12.5px] text-muted" dir="auto">{mapTitle}</p>
        </header>
        <div className="min-h-0 space-y-5 overflow-y-auto px-5 py-4">
          <fieldset disabled={analyzing} className="min-w-0 space-y-4">
            <div>
              <label htmlFor={`${id}-source`} className="mb-1.5 block text-[13px] font-medium">新内容</label>
              <textarea
                id={`${id}-source`}
                className="field w-full"
                value={source}
                onChange={(e) => { setSource(e.target.value); resetPreview() }}
                rows={5}
                maxLength={MAX_SOURCE_CHARS}
                placeholder="粘贴要纳入导图的补充资料、修订内容或会议记录"
                aria-describedby={`${id}-disclosure`}
                dir="auto"
                style={{ height: 'auto', resize: 'vertical' }}
              />
              <p className="mt-0.5 text-right text-[11.5px] tabular-nums text-muted">{source.length.toLocaleString('zh-CN')} / {MAX_SOURCE_CHARS.toLocaleString('zh-CN')}</p>
            </div>
            <fieldset className="min-w-0">
              <legend className="mb-2 text-[13px] font-medium">分析范围</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {branch && (
                  <div className="flex min-w-0 items-baseline gap-1.5">
                    <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-[13px]">
                      <input type="radio" name={`${id}-scope`} checked={scope === 'branch'}
                        className="accent-[var(--accent)]" onChange={() => { setScope('branch'); resetPreview() }} />
                      当前分支
                    </label>
                    <span className="min-w-0 break-words text-[12px] text-muted" dir="auto">「{nodeName(branch.text)}」</span>
                  </div>
                )}
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-[13px]">
                  <input type="radio" name={`${id}-scope`} checked={scope === 'map'}
                    className="accent-[var(--accent)]" onChange={() => { setScope('map'); resetPreview() }} />
                  整张导图
                </label>
              </div>
            </fieldset>
            <label className="inline-flex cursor-pointer items-center gap-2 text-[13px]">
              <input type="checkbox" className="accent-[var(--accent)]" checked={includeNotes}
                aria-describedby={`${id}-disclosure`} onChange={(e) => { setIncludeNotes(e.target.checked); resetPreview() }} />
              包含节点笔记
            </label>
          </fieldset>
          <p id={`${id}-disclosure`} className="text-[12.5px] leading-relaxed text-muted">
            选择「分析变更」后，新内容和所选范围内的节点文本{includeNotes ? '及笔记' : ''}将发送至你配置的 AI 服务。
            <span className="mt-0.5 block break-all" dir="ltr">{model} · {endpoint}</span>
          </p>
          {plan && (
            <section aria-labelledby={`${id}-preview`} className="space-y-2.5">
              <h3 ref={previewHeading} tabIndex={-1} id={`${id}-preview`} className="text-[13.5px] font-semibold">建议的变更</h3>
              {plan.changes.length ? (
                <>
                  {plan.changes.some(removesContent) && (
                    <p className="text-[12.5px] text-muted">删除和清空建议需手动勾选，请先核对要移除的内容。</p>
                  )}
                  <ul className="space-y-2.5">
                    {plan.changes.map((change) => (
                      <ChangePreview key={change.key} change={change} checked={checkedKeys.has(change.key)} disabled={needsAnalysis}
                        onChange={(checked) => toggle(change.key, checked)} />
                    ))}
                  </ul>
                </>
              ) : <p role="status" className="text-[13px] text-muted">AI 没有建议任何变更。你可以修改新内容后重新分析。</p>}
            </section>
          )}
        </div>
        <footer className="shrink-0 space-y-2 border-t border-line px-5 py-3">
          {(error || selectionError) && (
            <p role="alert" className="max-h-20 overflow-y-auto text-[12.5px] text-danger">
              {error || selectionError}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {analyzing && (
              <span role="status" className="mr-auto flex items-center gap-1.5 text-[12.5px] text-muted">
                <Loader2 size={14} aria-hidden className="animate-spin text-accent" /> 正在分析…
              </span>
            )}
            {!analyzing && !!plan?.changes.length && (
              <span role="status" className="mr-auto text-[12.5px] text-muted">已选中 {chosen.length} 项变更</span>
            )}
            <button className="btn bordered" onClick={close}>取消</button>
            <button className={`btn ${plan ? 'bordered' : 'primary'}`} disabled={analyzing || !source.trim()} onClick={() => void analyze()}>
              {plan ? '重新分析' : '分析变更'}
            </button>
            {plan && plan.changes.length > 0 && (
              <button className="btn primary" disabled={!canApply} onClick={apply}>应用选中的变更</button>
            )}
          </div>
        </footer>
      </div>
    </Modal>,
    document.body,
  )
}

function ChangePreview({ change, checked, disabled, onChange }: {
  change: UpdateChange
  checked: boolean
  disabled: boolean
  onChange(checked: boolean): void
}) {
  const label = change.kind === 'update_note'
    ? change.notes === null ? '清空笔记' : change.before.trim() ? '更新笔记' : '新增笔记'
    : CHANGE_LABELS[change.kind]
  const subject = nodeName(change.kind === 'update' ? change.before : change.text)

  return (
    <li className="rounded-xl border border-line p-3">
      <label className="flex cursor-pointer items-start gap-2.5 text-[13px] font-medium">
        <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]" checked={checked} disabled={disabled}
          aria-label={`${label}：${subject}`} onChange={(e) => onChange(e.target.checked)} />
        <span className="min-w-0 break-words">
          <span className={removesContent(change) ? 'text-danger' : 'text-accent'}>{label}</span>{' · '}<bdi>{subject}</bdi>
        </span>
      </label>
      <div className="ml-6 mt-2 space-y-1.5 text-[12.5px]">
        {change.kind === 'update' && (
          <dl className="grid gap-2 sm:grid-cols-2">
            <div className="min-w-0 rounded-lg bg-hover px-2.5 py-1.5">
              <dt className="text-muted">原文</dt>
              <dd className="whitespace-pre-wrap break-words" dir="auto">{change.before || '（空）'}</dd>
            </div>
            <div className="min-w-0 rounded-lg bg-active px-2.5 py-1.5">
              <dt className="text-muted">修改后</dt>
              <dd className="whitespace-pre-wrap break-words" dir="auto">{change.text}</dd>
            </div>
          </dl>
        )}
        {change.kind === 'update_note' && (
          <dl className="grid gap-2 sm:grid-cols-2">
            <div className="min-w-0 rounded-lg bg-hover px-2.5 py-1.5">
              <dt className="mb-1 text-muted">原笔记</dt>
              <dd className="max-h-48 overflow-y-auto"><NoteBody text={change.before} markdown={change.markdown} /></dd>
            </div>
            <div className="min-w-0 rounded-lg bg-active px-2.5 py-1.5">
              <dt className="mb-1 text-muted">修改后</dt>
              <dd className="max-h-48 overflow-y-auto"><NoteBody text={change.notes ?? ''} markdown={change.markdown} /></dd>
            </div>
          </dl>
        )}
        {change.kind === 'create' && (
          <>
            <p className="break-words text-muted">作为「<bdi>{nodeName(change.parentText)}</bdi>」的子节点新增。</p>
            {change.notes && (
              <div className="max-h-48 overflow-y-auto rounded-lg bg-active px-2.5 py-1.5">
                <p className="mb-1 text-muted">笔记</p>
                <NoteBody text={change.notes} markdown />
              </div>
            )}
          </>
        )}
        {change.kind === 'delete' && (
          <details open className="text-danger">
            <summary className="cursor-pointer">将删除 {change.affected.length} 个节点</summary>
            <ul className="ml-4 mt-1 list-disc space-y-0.5 break-words text-ink">
              {change.affected.map((node) => <li key={node.id} dir="auto">{nodeName(node.text)}</li>)}
            </ul>
          </details>
        )}
        <p className="whitespace-pre-wrap break-words text-muted"><span className="font-medium">依据</span> {change.reason}</p>
      </div>
    </li>
  )
}
