import { createPortal } from 'react-dom'
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import type { Review, RunView } from '../../shared/contract.ts'
import { requestReport } from './api.ts'
import { EmployeeReport, type ReportTab } from './EmployeeReport.tsx'
import { buildOffice, unitName, type EmployeeView } from './office.ts'
import './party.css'

// three.js only loads when someone opens the 3D view.
const Office3D = lazy(() => import('./Office3D.tsx'))

const STATE_ORDER: Record<EmployeeView['state'], number> = { typing: 0, away: 1, idle: 2, gone: 3 }

export const displayName = (name: string) => name === 'leader' ? '지휘관 · leader' : name

function verdictOf(review: Review) {
  if (review.verdict === 'PASS') return { kind: 'approve', label: '승인' }
  if (review.verdict === 'CHANGES_REQUIRED') return { kind: 'reject', label: '반려' }
  return { kind: 'pending', label: '검토 중' }
}

export function Party({ run, projectRuns = [run], now, askPending = false }: { run: RunView; projectRuns?: RunView[]; now: number; askPending?: boolean }) {
  const employees = useMemo(() => buildOffice(run, now).employees, [run, now])
  const members = useMemo(() => employees
    .map((member, index) => ({ member, index }))
    .sort((a, b) => STATE_ORDER[a.member.state] - STATE_ORDER[b.member.state] || a.index - b.index)
    .map(({ member }) => member), [employees])
  const latestReview = new Map<string, Review>()
  for (const review of run.state.reviews ?? []) {
    const previous = latestReview.get(review.reviewer)
    if (!previous || review.round >= previous.round) latestReview.set(review.reviewer, review)
  }
  const [open, setOpen] = useState<{ owner: string; tab: ReportTab } | null>(null)
  const [watching, setWatching] = useState(false)
  const watchButtonRef = useRef<HTMLButtonElement>(null)
  const triggerRef = useRef<HTMLElement | null>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const inspected = open ? members.find(({ name }) => name === open.owner) : undefined

  const titleRef = useRef<HTMLHeadingElement>(null)
  const close = () => {
    setOpen(null)
    // The card can vanish in a refresh while its dialog is open; fall back to the roster heading.
    requestAnimationFrame(() => (triggerRef.current?.isConnected ? triggerRef.current : titleRef.current)?.focus())
  }
  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    // Window-level so Escape still works after a click moves focus to the page body.
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); close() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open?.owner])
  const onDialogKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Tab') return
    const dialog = event.currentTarget
    // Skip controls hidden inside collapsed <details>, except that details' own summary.
    const focusable = [...dialog.querySelectorAll<HTMLElement>('button:not([disabled]), summary, [tabindex="0"]')].filter((element) => {
      for (let parent = element.parentElement; parent && parent !== dialog; parent = parent.parentElement) {
        if (parent instanceof HTMLDetailsElement && !parent.open && parent.querySelector(':scope > summary') !== element) return false
      }
      return true
    })
    const first = focusable[0]
    const last = focusable.at(-1)
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
  }

  return <section className="party" aria-label="대원 명단">
    <div className="party__head">
      <h2 className="party__title" ref={titleRef} tabIndex={-1}>대원 명단 <small>{members.length}명</small></h2>
      <button ref={watchButtonRef} type="button" className="watch-button" aria-haspopup="dialog" onClick={() => setWatching(true)}>지휘통제실 · 3D</button>
    </div>
    <ul className="party__list">
        {members.map((member) => {
          const todos = run.state.tasks?.find((task) => task.id === member.task?.id)?.todos ?? []
          const done = todos.filter((todo) => todo.done).length
          const review = latestReview.get(member.name)
          const verdict = review && verdictOf(review)
          return <li key={member.name}>
            <button type="button" className={`party-card party-card--${member.state}`} data-employee={member.name} data-state={member.state} aria-haspopup="dialog" aria-label={`${displayName(member.name)} 자세히 보기`}
              onClick={(event) => { triggerRef.current = event.currentTarget; setOpen({ owner: member.name, tab: 'current' }) }}>
              <span className="party-card__head">
                <span className="party-card__name">{displayName(member.name)}</span>
                <span className="party-card__class">{unitName(member.department)}</span>
              </span>
              <span className="party-card__status">{member.statusLabel}</span>
              <span className="party-card__quest" title={member.task?.title ?? member.lastCompletedTask?.title}>
                {member.task ? member.task.title : member.lastCompletedTask ? `완료 · ${member.lastCompletedTask.title}` : '맡은 일 없음'}
              </span>
              {todos.length > 0 && <span className="party-card__xp" style={{ '--done': done / todos.length } as CSSProperties}><span>TODO {done}/{todos.length}</span></span>}
              {verdict && <span className={`party-card__verdict party-card__verdict--${verdict.kind}`}>{verdict.label} R{review.round}</span>}
              <span className="party-card__meta">모델 · {member.model || '미보고'}<br />노력 · {member.effort || '미보고'}</span>
            </button>
          </li>
        })}
      </ul>
    {watching && <Suspense fallback={<div className="watch-loading" role="status">3D 지휘통제실을 여는 중…</div>}>
      <Office3D title={run.title || run.state.title || '임무'} members={employees} askPending={askPending} blocked={open !== null}
        verdicts={new Map([...latestReview].map(([name, review]) => [name, review.verdict]))}
        todos={new Map(employees.map((member) => [member.name, run.state.tasks?.find((task) => task.id === member.task?.id)?.todos ?? []]))}
        onRequestReport={(name) => requestReport(run.id, name)}
        onSelect={(name, trigger) => { triggerRef.current = trigger; setOpen({ owner: name, tab: 'current' }) }}
        onClose={() => { setWatching(false); requestAnimationFrame(() => watchButtonRef.current?.focus()) }} />
    </Suspense>}
    {/* Portal so the dialog stacks above the 3D view, which also lives on <body>. */}
    {open && createPortal(<div className="party-dialog-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) close() }}>
      <aside className="party-dialog" role="dialog" aria-modal="true" aria-label={`${displayName(open.owner)} 업무`} onKeyDown={onDialogKeyDown}>
        <header className="party-dialog__header">
          <div>
            <h2>{inspected ? displayName(inspected.name) : '대원 정보를 찾을 수 없습니다'}</h2>
            {inspected && <p>{unitName(inspected.department)} · {inspected.statusLabel}</p>}
          </div>
          <button ref={closeRef} type="button" className="party-dialog__close" onClick={close}>닫기</button>
        </header>
        {inspected
          ? <EmployeeReport owner={open.owner} runs={projectRuns} currentRunId={run.id} tab={open.tab} onTabChange={(tab) => setOpen((value) => value && { ...value, tab })} now={now} />
          : <p>최신 보고의 대원 명단을 확인하십시오.</p>}
      </aside>
    </div>, document.body)}
  </section>
}
