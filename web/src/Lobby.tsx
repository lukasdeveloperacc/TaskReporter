import { useState } from 'react'
import { floorStatus } from '../../shared/contract.ts'
import type { AskView, ProjectView } from '../../shared/contract.ts'
import { chooseProjectRun, orderProjectFloors } from './floors.ts'
import { buildOffice } from './office.ts'
import { Portrait } from './Party.tsx'
import { CHAPTERS, chapterOf } from './QuestMap.tsx'

type LobbyProps = {
  projects: ProjectView[]
  asks: AskView[]
  now: number
  onOpen: (path: string) => void
  onSetVisibility: (path: string, hidden: boolean) => Promise<void>
  onOpenAsk: (id: string) => void
}

const MAX_PORTRAITS = 5

export const statusCopy = {
  ask: '결재 기다림',
  away: '자리 비움',
  on: '진행 중',
  off: '쉬는 중',
} as const

export default function Lobby({ projects, asks, now, onOpen, onSetVisibility, onOpenAsk }: LobbyProps) {
  const ordered = orderProjectFloors(projects)
  const hiddenProjects = projects.filter((project) => project.hidden)
  const pendingAsks = asks.flatMap((ask) => {
    if (ask.status !== 'pending') return []
    const project = projects.find((item) => item.runs.some((run) => run.id === ask.run_id))
    return project ? [{ ask, project }] : []
  })
  // Active quests first; each group keeps the stable path order so cards do not jump between reports.
  const entries = ordered.map(({ project }, index) => ({ project, index, status: floorStatus(project, asks, now) }))
  const groups = [
    { title: '진행 중인 퀘스트', items: entries.filter(({ status }) => status !== 'off') },
    { title: '쉬는 퀘스트', items: entries.filter(({ status }) => status === 'off') },
  ]
  const [openMenuPath, setOpenMenuPath] = useState<string | null>(null)
  const [hiddenManagerOpen, setHiddenManagerOpen] = useState(false)
  const [busyPath, setBusyPath] = useState<string | null>(null)
  const [visibilityError, setVisibilityError] = useState<{ path: string; hidden: boolean; message: string } | null>(null)

  async function setVisibility(path: string, hidden: boolean) {
    if (busyPath) return
    setBusyPath(path)
    setVisibilityError(null)
    try {
      await onSetVisibility(path, hidden)
      setOpenMenuPath(null)
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : '알 수 없는 오류'
      setVisibilityError({ path, hidden, message: `프로젝트를 ${hidden ? '숨기지' : '다시 표시하지'} 못했어요. ${reason}` })
    } finally {
      setBusyPath(null)
    }
  }

  const hiddenManagerToggle = hiddenProjects.length > 0 && (
    <button className="ghost-button" type="button" aria-expanded={hiddenManagerOpen} aria-controls="hidden-projects-manager" onClick={() => setHiddenManagerOpen((open) => !open)}>
      {hiddenManagerOpen ? '숨긴 프로젝트 닫기' : `숨긴 프로젝트 ${hiddenProjects.length}개`}
    </button>
  )

  return (
    <main className="board-page">
      <header className="board-heading">
        <p className="eyebrow">QUEST BOARD</p>
        <h1>어떤 퀘스트를 볼까요?</h1>
        <p>프로젝트마다 진행 중인 퀘스트와 파티를 모았어요. 카드를 누르면 들어가요.</p>
      </header>

      {pendingAsks.length > 0 && (
        <section className="event-list" aria-label="결재 대기">
          <h2>⚠ 결재가 필요해요</h2>
          {pendingAsks.map(({ ask, project }) => (
            <button className="event-banner" type="button" key={ask.id} onClick={() => onOpenAsk(ask.id)}>
              <span className="event-banner__icon" aria-hidden="true">!</span>
              <span className="event-banner__text"><strong>{project.name}</strong><small>{ask.question}</small></span>
              <span className="event-banner__cta">선택하기</span>
            </button>
          ))}
        </section>
      )}

      {ordered.length === 0 ? (
        <section className="board-empty" aria-live="polite">
          <h2>{projects.length === 0 ? '아직 퀘스트가 없어요' : '숨긴 프로젝트만 있어요'}</h2>
          <p>{projects.length === 0 ? '에이전트 팀의 첫 보고가 오면 여기에 카드가 생겨요.' : '숨긴 프로젝트를 다시 표시하면 보드에 나타나요.'}</p>
          {hiddenManagerToggle}
        </section>
      ) : (
        <>{groups.map((group) => group.items.length > 0 && <section className="quest-group" key={group.title} aria-label={group.title}>
          <h2 className="quest-group__title">{group.title} <small>{group.items.length}</small></h2>
          <ul className="quest-grid">
          {group.items.map(({ project, index }) => {
            const status = entries[index].status
            const run = chooseProjectRun(project)
            const runTitle = run ? run.title || run.state.title || '제목 없는 퀘스트' : '아직 보고 없음'
            const chapter = chapterOf(run?.state.stage)
            const party = run ? buildOffice(run, now).employees : []
            const askCount = asks.filter((ask) => ask.status === 'pending' && project.runs.some((item) => item.id === ask.run_id)).length
            return (
              <li className={`quest-card quest-card--${status}`} key={project.path}>
                <button className="quest-card__open" data-status={status} type="button" disabled={!run} onClick={() => onOpen(project.path)}
                  aria-label={`${project.name}, ${runTitle}, ${statusCopy[status]}${run ? `, ${chapter.stopped ? '중단' : `${chapter.index + 1}장 ${CHAPTERS[chapter.index]}`}, 파티 ${party.length}명` : ''}${askCount ? `, 결재 ${askCount}건` : ''}`}>
                  <span className="quest-card__top">
                    <span className="status-pill" data-status={status}><i aria-hidden="true" />{statusCopy[status]}</span>
                    {askCount > 0 && <span className="quest-card__event">⚠ 결재 {askCount}</span>}
                  </span>
                  <span className="quest-card__name" title={project.name}>{project.name}</span>
                  <span className="quest-card__quest" title={runTitle}>{runTitle}</span>
                  {run && <span className="quest-card__chapters">
                    {CHAPTERS.map((name, i) => <i key={name} className={chapter.stopped ? 'stopped' : i < chapter.index || CHAPTERS[chapter.index] === '완료' ? 'done' : i === chapter.index ? 'current' : ''} />)}
                    <span>{chapter.stopped ? '중단' : CHAPTERS[chapter.index]}</span>
                  </span>}
                  <span className="quest-card__party">
                    {party.slice(0, MAX_PORTRAITS).map((member) => <span key={member.name} className={`quest-card__member quest-card__member--${member.state}`}><Portrait frame={member.frame} /></span>)}
                    {party.length > MAX_PORTRAITS && <span className="quest-card__more">+{party.length - MAX_PORTRAITS}</span>}
                  </span>
                </button>
                <div className="quest-card__menu">
                  <button className="icon-button" type="button" aria-label={`${project.name} 메뉴`} aria-expanded={openMenuPath === project.path} aria-controls={`project-menu-${index}`}
                    onClick={() => setOpenMenuPath((path) => path === project.path ? null : project.path)}>⋯</button>
                  <div className="quest-card__menu-list" id={`project-menu-${index}`} hidden={openMenuPath !== project.path}>
                    <button type="button" disabled={busyPath !== null} onClick={() => void setVisibility(project.path, true)}>이 프로젝트 숨기기</button>
                  </div>
                </div>
              </li>
            )
          })}
          </ul>
        </section>)}</>
      )}

      {ordered.length > 0 && hiddenManagerToggle}
      {hiddenProjects.length > 0 && (
        <section className="hidden-manager" id="hidden-projects-manager" aria-label="숨긴 프로젝트" hidden={!hiddenManagerOpen}>
          <h2>숨긴 프로젝트</h2>
          {hiddenProjects.map((project) => (
            <div className="hidden-project" key={project.path}>
              <div className="hidden-project__details">
                <strong title={project.name}>{project.name}</strong>
                <small title={project.path}>{project.path}</small>
              </div>
              <button type="button" aria-label={`${project.name} 다시 표시`} disabled={busyPath !== null} onClick={() => void setVisibility(project.path, false)}>다시 표시</button>
            </div>
          ))}
        </section>
      )}
      {busyPath && <p className="inline-state" role="status">표시 상태를 저장하고 있어요…</p>}
      {visibilityError && (
        <div className="visibility-error" role="alert">
          <span>{visibilityError.message}</span>
          <button type="button" disabled={busyPath !== null} onClick={() => void setVisibility(visibilityError.path, visibilityError.hidden)}>다시 시도</button>
        </div>
      )}
    </main>
  )
}
