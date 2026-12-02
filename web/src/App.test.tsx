// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AskView, ProjectView, RunView, StateSnapshot } from '../../shared/contract.ts'
import App from './App.tsx'
import { answerAsk, getDoc, getState, setProjectVisibility, subscribe } from './api.ts'

vi.mock('./api.ts', () => ({ getState: vi.fn(), getDoc: vi.fn(), subscribe: vi.fn(() => vi.fn()), answerAsk: vi.fn(), setProjectVisibility: vi.fn() }))
vi.mock('./Party.tsx', () => ({
  Party: (props: { run: { id: string } }) => <div data-testid="party"><span data-testid="party-run">{props.run.id}</span></div>,
  Portrait: () => null,
}))

const ask: AskView = { id: 'ask-doc', run_id: 'newer', question: '문서를 다시 볼까요?', options: ['다시 계획', '계속'], recommended: '다시 계획', status: 'pending', answer: null }

function run(id: string, date: string, ended: string | null = null): RunView {
  return { id, project_path: '/workspace/alpha', title: `제목 ${id}`, doc_path: null, doc_accessible: false, state: { stage: ended ? '완료' : '구현', summary: '작업 중' }, last_report_at: date, ended_at: ended }
}

const newer = { ...run('newer', '2026-10-19T07:30:00.000Z'), state: { stage: '구현', summary: '작업 중', todo: '접근성 확인', blockers: '리뷰 응답 대기' } }
const older = { ...run('older', '2026-10-19T07:00:00.000Z'), state: { stage: '구현', summary: '작업 중', todo: '', blockers: '' } }
const ended = run('ended', '2026-10-19T06:00:00.000Z', '2026-10-19T06:30:00.000Z')
const project: ProjectView = { path: '/workspace/alpha', name: 'alpha', in_workspace: true, runs: [older, newer, ended] }
let docChanged: ((event: { run_id: string; path: string }) => void) | undefined
let stateChanged: (() => void) | undefined
let reconnected: (() => void) | undefined

function snapshot(overrides: Partial<StateSnapshot> = {}): StateSnapshot {
  return { projects: [project], asks: [], ...overrides }
}

async function renderApp(state: StateSnapshot, hash = '#/') {
  vi.mocked(getState).mockResolvedValue(state)
  window.location.hash = hash
  render(<App />)
  await waitFor(() => expect(getState).toHaveBeenCalled())
}

describe('App route integration', () => {
  it('shows the selected run review verdict and full result even without reviewer tasks', async () => {
    const reviewed = { ...newer, state: { ...newer.state, reviews: [{ round: 2, reviewer: 'Karpathy Agent', verdict: 'CHANGES_REQUIRED', note: '첫 줄: 수정할 문제\n둘째 줄: 재현 방법과 검증 결과' }] } }
    await renderApp(snapshot({ projects: [{ ...project, runs: [older, reviewed] }] }), '#/run/newer')
    expect(await screen.findByText('CHANGES_REQUIRED')).toBeTruthy()
    expect(screen.getByText(/첫 줄: 수정할 문제/).textContent).toBe('첫 줄: 수정할 문제\n둘째 줄: 재현 방법과 검증 결과')
    fireEvent.change(screen.getByRole('combobox', { name: '진행 중인 임무 선택' }), { target: { value: 'older' } })
    expect(await screen.findByText('아직 보고된 리뷰 결과가 없습니다.')).toBeTruthy()
    expect(screen.queryByText('CHANGES_REQUIRED')).toBeNull()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    window.location.hash = '#/'
    vi.mocked(subscribe).mockImplementation((onChanged, onDocChanged, onReconnect) => {
      stateChanged = onChanged
      docChanged = onDocChanged
      reconnected = onReconnect
      return vi.fn()
    })
  })

  it('opens the newest active run from the quest board', async () => {
    await renderApp(snapshot())
    fireEvent.click(await screen.findByRole('button', { name: /^alpha,/ }))
    await waitFor(() => expect(screen.getByTestId('party-run').textContent).toBe('newer'))
  })

  it('opens the most recently ended run when the project has no active run', async () => {
    const allEnded = { ...project, runs: [ended, { ...older, ended_at: '2026-10-19T06:20:00.000Z' }] }
    await renderApp(snapshot({ projects: [allEnded] }))
    fireEvent.click(await screen.findByRole('button', { name: /^alpha,/ }))
    await waitFor(() => expect(screen.getByTestId('party-run').textContent).toBe('ended'))
  })

  it('lets the user choose among active runs and switches the party run', async () => {
    await renderApp(snapshot(), '#/run/newer')
    const picker = await screen.findByRole('combobox', { name: '진행 중인 임무 선택' })
    fireEvent.change(picker, { target: { value: 'older' } })
    await waitFor(() => expect(screen.getByTestId('party-run').textContent).toBe('older'))
  })

  it('distinguishes equal run titles and preserves selection after another run reports', async () => {
    const sameTitleProject = { ...project, runs: [older, newer].map((item) => ({ ...item, title: '같은 제목' })) }
    await renderApp(snapshot({ projects: [sameTitleProject] }), '#/run/older')
    const picker = await screen.findByRole('combobox', { name: '진행 중인 임무 선택' })
    expect(screen.getByRole('option', { name: '같은 제목 · older' })).toBeTruthy()
    expect(screen.getByRole('option', { name: '같은 제목 · newer' })).toBeTruthy()
    expect(screen.getByText('실행 ID · older')).toBeTruthy()
    vi.mocked(getState).mockResolvedValue(snapshot({ projects: [{ ...sameTitleProject, runs: sameTitleProject.runs.map((item) => item.id === 'newer' ? { ...item, last_report_at: '2026-10-24T00:00:00Z' } : item) }] }))
    act(() => stateChanged?.())
    await waitFor(() => expect(getState).toHaveBeenCalledTimes(2))
    expect(screen.getByTestId('party-run').textContent).toBe('older')
    expect((picker as HTMLSelectElement).value).toBe('older')
  })


  it('shows and dismisses document-change notices for the open run', async () => {
    await renderApp(snapshot(), '#/run/newer')
    await waitFor(() => expect(docChanged).toBeTypeOf('function'))
    act(() => docChanged?.({ run_id: 'newer', path: 'docs/plan.md' }))
    expect(await screen.findByText('기획 변경 공지')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '기획 변경 공지 닫기' }))
    await waitFor(() => expect(screen.queryByText('기획 변경 공지')).toBeNull())
  })

  it('shows user todo and blockers, with clear empty values when absent', async () => {
    await renderApp(snapshot(), '#/run/newer')
    expect(screen.getByText('접근성 확인')).toBeTruthy()
    expect(screen.getByText('리뷰 응답 대기')).toBeTruthy()
    fireEvent.change(screen.getByRole('combobox', { name: '진행 중인 임무 선택' }), { target: { value: 'older' } })
    await waitFor(() => expect(screen.getByTestId('party-run').textContent).toBe('older'))
    expect(screen.getByText('다음 할 일').parentElement?.textContent).toContain('없음')
    expect(screen.getByText('차단 요인').parentElement?.textContent).toContain('없음')
  })

  it('refetches a same-path document after its change event', async () => {
    vi.mocked(getDoc)
      .mockResolvedValueOnce({ path: 'docs/plan.md', text: '처음 내용' })
      .mockResolvedValueOnce({ path: 'docs/plan.md', text: '수정된 내용' })
    const docRun = { ...newer, doc_path: 'docs/plan.md', doc_accessible: true }
    const docProject = { ...project, runs: project.runs.map((run) => run.id === 'newer' ? docRun : run) }
    await renderApp(snapshot({ projects: [docProject] }), '#/run/newer')
    expect(await screen.findByText('처음 내용')).toBeTruthy()
    await waitFor(() => expect(docChanged).toBeTypeOf('function'))
    act(() => docChanged?.({ run_id: 'newer', path: 'docs/plan.md' }))
    expect(await screen.findByText('수정된 내용')).toBeTruthy()
    expect(screen.getByText('기획 변경 공지')).toBeTruthy()
    expect(getDoc).toHaveBeenCalledTimes(2)
  })

  it('refreshes the current document after a report or EventSource reconnect', async () => {
    vi.mocked(getDoc)
      .mockResolvedValueOnce({ path: 'docs/plan.md', text: '처음 내용' })
      .mockResolvedValueOnce({ path: 'docs/plan.md', text: '보고 후 내용' })
      .mockResolvedValueOnce({ path: 'docs/plan.md', text: '재연결 후 내용' })
    const docRun = { ...newer, doc_path: 'docs/plan.md', doc_accessible: true }
    const docProject = { ...project, runs: project.runs.map((run) => run.id === 'newer' ? docRun : run) }
    await renderApp(snapshot({ projects: [docProject] }), '#/run/newer')
    expect(await screen.findByText('처음 내용')).toBeTruthy()

    vi.mocked(getState).mockResolvedValue(snapshot({ projects: [docProject] }))
    act(() => stateChanged?.())
    await waitFor(() => expect(getState).toHaveBeenCalledTimes(2))
    expect(getDoc).toHaveBeenCalledTimes(1)

    const reportedRun = { ...docRun, last_report_at: '2026-10-19T07:35:00.000Z' }
    vi.mocked(getState).mockResolvedValue(snapshot({ projects: [{ ...docProject, runs: docProject.runs.map((run) => run.id === 'newer' ? reportedRun : run) }] }))
    act(() => stateChanged?.())
    expect(await screen.findByText('보고 후 내용')).toBeTruthy()

    act(() => reconnected?.())
    expect(await screen.findByText('재연결 후 내용')).toBeTruthy()
    expect(getDoc).toHaveBeenCalledTimes(3)
  })

  it('opens a run directly from its hash link', async () => {
    await renderApp(snapshot(), '#/run/older')
    expect((await screen.findByTestId('party-run')).textContent).toBe('older')
  })

  it('keeps direct quest entry enabled while its initial snapshot is loading', async () => {
    let resolveState!: (state: StateSnapshot) => void
    vi.mocked(getState).mockReturnValue(new Promise((resolve) => { resolveState = resolve }))
    window.location.hash = '#/run/newer'
    render(<App />)
    expect(screen.getByRole('status').textContent).toContain('임무 현황을 불러오는 중')
    await act(async () => { resolveState(snapshot()); await Promise.resolve() })
    expect(await screen.findByTestId('party')).toBeTruthy()
  })

  it('preserves quest intent after an initial load error and enables it after retry succeeds', async () => {
    vi.mocked(getState).mockRejectedValueOnce(new Error('temporary offline'))
    window.location.hash = '#/run/newer'
    render(<App />)
    const retry = await screen.findByRole('button', { name: '다시 불러오기' })
    expect(screen.getByRole('alert').textContent).toContain('temporary offline')
    vi.mocked(getState).mockResolvedValueOnce(snapshot())
    fireEvent.click(retry)
    expect((await screen.findByTestId('party-run')).textContent).toBe('newer')
  })

  it('keeps browsing enabled across snapshots and project changes', async () => {
    await renderApp(snapshot(), '#/run/newer')

    vi.mocked(getState).mockResolvedValue(snapshot({ projects: [{ ...project, runs: [older, { ...newer, last_report_at: '2026-10-19T07:45:00.000Z' }, ended] }] }))
    act(() => stateChanged?.())
    expect(await screen.findByTestId('party')).toBeTruthy()

    window.location.hash = '#/'
    await waitFor(() => expect(screen.getByRole('button', { name: /^alpha,/ })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: /^alpha,/ }))
    expect(await screen.findByTestId('party')).toBeTruthy()
  })

  it('returns to the mission board for a malformed run link', async () => {
    await renderApp(snapshot(), '#/run/%')
    expect(await screen.findByRole('button', { name: /^alpha,/ })).toBeTruthy()
  })

  it('offers a pending approval from the floor and tracks doc notices', async () => {
    await renderApp(snapshot({ asks: [ask] }), '#/run/newer')
    fireEvent.click(await screen.findByRole('button', { name: /결재 요청/ }))
    expect(await screen.findByRole('dialog', { name: '사령관 결재 요청' })).toBeTruthy()
  })

  it('opens and answers a hidden project approval from the lobby with keyboard focus', async () => {
    vi.mocked(answerAsk).mockResolvedValue({ ok: true })
    await renderApp(snapshot({ projects: [{ ...project, hidden: true }], asks: [ask] }))
    fireEvent.click(await screen.findByRole('button', { name: /문서를 다시 볼까요/ }))
    expect(await screen.findByRole('dialog', { name: '사령관 결재 요청' })).toBeTruthy()
    const option = screen.getByRole('button', { name: /다시 계획/ })
    await waitFor(() => expect(document.activeElement).toBe(option))
    screen.getByRole('button', { name: '결재 창 닫기' }).focus()
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '계속' }))
    fireEvent.click(option)
    await waitFor(() => expect(answerAsk).toHaveBeenCalledWith(ask.id, '다시 계획'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByRole('button', { name: /^alpha,/ })).toBeNull()
  })

  it('hides and restores a project through the server visibility API', async () => {
    vi.mocked(setProjectVisibility).mockResolvedValue({ ok: true })
    await renderApp(snapshot())
    fireEvent.click(await screen.findByRole('button', { name: 'alpha 메뉴' }))
    fireEvent.click(screen.getByRole('button', { name: '이 프로젝트 숨기기' }))
    await waitFor(() => expect(setProjectVisibility).toHaveBeenCalledWith(project.path, true))
    await waitFor(() => expect(screen.queryByRole('button', { name: /^alpha,/ })).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: '숨긴 프로젝트 1개' }))
    fireEvent.click(screen.getByRole('button', { name: 'alpha 다시 표시' }))
    await waitFor(() => expect(setProjectVisibility).toHaveBeenCalledWith(project.path, false))
    expect(await screen.findByRole('button', { name: /^alpha,/ })).toBeTruthy()
  })

  it('allows a direct link to a hidden project', async () => {
    await renderApp(snapshot({ projects: [{ ...project, hidden: true }] }), '#/run/newer')
    expect((await screen.findByTestId('party-run')).textContent).toBe('newer')
  })

})
