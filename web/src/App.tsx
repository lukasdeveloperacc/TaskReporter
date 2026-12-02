import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ProjectView, RunView, StateSnapshot } from '../../shared/contract.ts'
import { getState, setProjectVisibility, subscribe } from './api.ts'
import Lobby from './Lobby.tsx'
import { AskDialog, DocNotice, DocumentPanel, Journal } from './Panels.tsx'
import { chooseProjectRun } from './floors.ts'
import { Party } from './Party.tsx'
import { QuestMap } from './QuestMap.tsx'
import { ReviewResults } from './ReviewResults.tsx'

type Route = { runId: string | null }

function readRoute(): Route {
  const match = window.location.hash.match(/^#\/run\/([^/?#]+)/)
  if (!match) return { runId: null }
  try {
    return { runId: decodeURIComponent(match[1]) }
  } catch {
    return { runId: null }
  }
}

export default function App() {
  const [snapshot, setSnapshot] = useState<StateSnapshot>({ projects: [], asks: [] })
  const [route, setRoute] = useState<Route>(() => readRoute())
  const [now, setNow] = useState(() => Date.now())
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState<{ runId: string; path: string } | null>(null)
  const [selectedAskId, setSelectedAskId] = useState<string | null>(null)
  const [documentRevision, setDocumentRevision] = useState(0)
  const snapshotRef = useRef(snapshot)
  const routeRef = useRef(route)
  snapshotRef.current = snapshot
  routeRef.current = route
  const closeAsk = useCallback(() => setSelectedAskId(null), [])

  const refresh = useCallback(async () => {
    try {
      const next = await getState()
      const runId = routeRef.current.runId
      const previousRun = snapshotRef.current.projects.flatMap((project) => project.runs).find((run) => run.id === runId)
      const nextRun = next.projects.flatMap((project) => project.runs).find((run) => run.id === runId)
      if (previousRun && nextRun && previousRun.doc_path && (
        previousRun.doc_path !== nextRun.doc_path ||
        previousRun.doc_accessible !== nextRun.doc_accessible ||
        previousRun.last_report_at !== nextRun.last_report_at
      )) setDocumentRevision((revision) => revision + 1)
      snapshotRef.current = next
      setSnapshot(next)
      setLoadError('')
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : '관제실 상태를 불러오지 못했습니다.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    const unsubscribe = subscribe(() => { void refresh() }, (event) => {
      if (event.run_id === routeRef.current.runId) {
        setNotice({ runId: event.run_id, path: event.path })
        setDocumentRevision((revision) => revision + 1)
      }
    }, () => setDocumentRevision((revision) => revision + 1))
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    const onHashChange = () => {
      const nextRoute = readRoute()
      setRoute(nextRoute)
      setSelectedAskId(null)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => {
      unsubscribe()
      window.clearInterval(timer)
      window.removeEventListener('hashchange', onHashChange)
    }
  }, [refresh, route.runId])

  const activeProject = useMemo(() => snapshot.projects.find((project) => project.runs.some((run) => run.id === route.runId)), [snapshot.projects, route.runId])
  const selectedRun = activeProject?.runs.find((run) => run.id === route.runId)
  const activeRuns = activeProject?.runs.filter((run) => !run.ended_at)
    .sort((a, b) => Date.parse(b.last_report_at) - Date.parse(a.last_report_at) || b.id.localeCompare(a.id)) ?? []
  const selectedAsk = snapshot.asks.find((ask) => ask.id === selectedAskId && ask.status === 'pending') ?? null
  const runAsks = activeProject?.runs.flatMap((run) => snapshot.asks.filter((ask) => ask.run_id === run.id)) ?? []
  const endedRuns = activeProject?.runs.filter((run) => run.ended_at) ?? []
  function openProject(path: string) {
    const project = snapshot.projects.find((item) => item.path === path)
    const run = project && chooseProjectRun(project)
    if (run) window.location.hash = `#/run/${encodeURIComponent(run.id)}`
  }

  function selectRun(id: string) {
    window.location.hash = `#/run/${encodeURIComponent(id)}`
  }

  async function changeVisibility(path: string, hidden: boolean) {
    await setProjectVisibility(path, hidden)
    const next = { ...snapshotRef.current, projects: snapshotRef.current.projects.map((project) => project.path === path ? { ...project, hidden } : project) }
    snapshotRef.current = next
    setSnapshot(next)
  }

  if (!selectedRun || !activeProject) {
    return (
      <div className="app-shell">
        <TopBar onHome={() => { window.location.hash = '#/' }} offline={Boolean(loadError)} />
        {loadError && <div className="load-error" role="alert"><span>{loadError}</span><button type="button" onClick={() => { setLoading(true); void refresh() }}>다시 불러오기</button></div>}
        {loading && snapshot.projects.length === 0 ? <LoadingLobby /> : <Lobby projects={snapshot.projects} asks={snapshot.asks} now={now} onOpen={openProject} onSetVisibility={changeVisibility} onOpenAsk={setSelectedAskId} />}
        <AskDialog ask={selectedAsk} onClose={closeAsk} />
      </div>
    )
  }

  return (
    <div className="app-shell">
      <TopBar onHome={() => { window.location.hash = '#/' }} projectName={activeProject.name} offline={Boolean(loadError)} />
      {loadError && <div className="load-error" role="alert"><span>{loadError}</span><button type="button" onClick={() => { setLoading(true); void refresh() }}>다시 불러오기</button></div>}
      <main className="quest-page">
        <header className="quest-heading">
          <div>
            <button className="back-link" type="button" onClick={() => { window.location.hash = '#/' }}>← 퀘스트 보드</button>
            <p className="eyebrow">{activeProject.name}</p>
            <h1>{selectedRun.title || selectedRun.state.title || '제목 없는 퀘스트'}</h1>
            <p className="quest-heading__path">{activeProject.path}</p>
          </div>
          {!selectedRun.ended_at && activeRuns.length > 1 && <label className="run-picker">진행 중인 퀘스트 {activeRuns.length}개<select aria-label="진행 중 run" value={selectedRun.id} onChange={(event) => selectRun(event.target.value)}>{activeRuns.map((run) => <option value={run.id} key={run.id}>{run.title || run.state.title || '제목 미보고'} · {run.id}</option>)}</select></label>}
        </header>
        {runAsks.filter((ask) => ask.status === 'pending').map((ask) => <button className="event-banner" type="button" key={ask.id} onClick={() => setSelectedAskId(ask.id)}><span className="event-banner__icon" aria-hidden="true">!</span><span className="event-banner__text"><strong>결재가 필요해요</strong><small>{ask.question}</small></span><span className="event-banner__cta">선택하기</span></button>)}
        {notice?.runId === selectedRun.id && <DocNotice path={notice.path} onDismiss={() => setNotice(null)} />}
        <QuestMap stage={selectedRun.state.stage} ended={Boolean(selectedRun.ended_at)} />
        <section className="quest-log" aria-label="run 진행 요약">
          <div className="quest-log__now">
            <span className="status-pill" data-status={selectedRun.ended_at ? 'off' : 'on'}><i aria-hidden="true" />{selectedRun.ended_at ? '퀘스트 종료' : '파티 진행 중'}</span>
            <p className="quest-log__summary">{selectedRun.state.summary || '아직 요약이 없어요. 파티의 다음 보고를 기다리는 중이에요.'}</p>
          </div>
          <dl className="quest-log__facts">
            <div><dt>내가 할 일</dt><dd>{selectedRun.state.todo?.trim() || '없음'}</dd></div>
            <div><dt>막힌 곳</dt><dd>{selectedRun.state.blockers?.trim() || '없음'}</dd></div>
            <div><dt>마지막 보고</dt><dd>{new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit' }).format(new Date(selectedRun.last_report_at))}</dd></div>
          </dl>
          <p className="quest-log__id">실행 ID · {selectedRun.id}</p>
        </section>
        <div className="quest-layout">
          <Party key={selectedRun.id} run={selectedRun} projectRuns={activeProject.runs} now={now} askPending={runAsks.some((ask) => ask.run_id === selectedRun.id && ask.status === 'pending')} />
          <aside className="run-panels" aria-label="프로젝트 기록과 문서">
            <div className="panel-section"><ReviewResults reviews={selectedRun.state.reviews ?? []} /></div>
            <DocumentPanel run={selectedRun} revision={documentRevision} />
            <Journal key={activeProject.path} runs={endedRuns} onOpenSnapshot={() => undefined} />
          </aside>
        </div>
      </main>
      <AskDialog ask={selectedAsk} onClose={closeAsk} />
    </div>
  )
}

function TopBar({ onHome, projectName, offline = false }: { onHome: () => void; projectName?: string; offline?: boolean }) {
  return <header className="topbar"><button type="button" className="brand" onClick={onHome} aria-label="퀘스트 보드로 이동"><span className="brand__glyph" aria-hidden="true"><i /><i /><i /><i /></span><span>오피스 리포터<small>AGENT PARTY QUESTS</small></span></button><div className="topbar__right"><span className="server-indicator" data-offline={offline || undefined}><i />{offline ? '서버 연결 끊김' : '로컬 서버 연결됨'}</span>{projectName && <span className="topbar__project">{projectName}</span>}</div></header>
}

function LoadingLobby() {
  return <main className="lobby-loading" role="status"><span className="loading-lamp" /><p>퀘스트를 불러오고 있어요…</p></main>
}
