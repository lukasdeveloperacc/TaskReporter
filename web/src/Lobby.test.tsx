// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { AskView, ProjectView, RunView } from '../../shared/contract.ts'
import Lobby from './Lobby.tsx'

const now = Date.parse('2026-10-19T08:00:00.000Z')

function run(id: string, last = '2026-10-19T07:59:00.000Z'): RunView {
  return { id, project_path: `/workspace/${id}`, title: `작업 ${id}`, doc_path: null, doc_accessible: false, state: { stage: '구현' }, last_report_at: last, ended_at: null }
}

function project(name: string, runs: RunView[]): ProjectView {
  return { path: `/workspace/${name}`, name, in_workspace: true, runs }
}

describe('Lobby', () => {
  it('shows one card per project and marks the card with a pending ask', () => {
    const projects = [project('alpha', [run('a')]), project('beta', [run('b')])]
    const asks: AskView[] = [{ id: 'ask-1', run_id: 'b', question: '배포할까요?', options: ['예', '아니오'], recommended: '예', status: 'pending', answer: null }]
    render(<Lobby projects={projects} asks={asks} now={now} onOpen={vi.fn()} onSetVisibility={vi.fn()} onOpenAsk={vi.fn()} />)

    expect(screen.getByRole('button', { name: /alpha.*진행 중/ })).toBeTruthy()
    const betaFloor = screen.getByRole('button', { name: /beta, .*결재 대기/ })
    expect(betaFloor.getAttribute('data-status')).toBe('ask')
    expect(betaFloor.textContent).toContain('결재 대기')
  })

  it('opens the clicked project and provides an empty state with no projects', () => {
    const onOpen = vi.fn()
    const { rerender } = render(<Lobby projects={[project('alpha', [run('a')])]} asks={[]} now={now} onOpen={onOpen} onSetVisibility={vi.fn()} onOpenAsk={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /alpha.*진행 중/ }))
    expect(onOpen).toHaveBeenCalledWith('/workspace/alpha')

    rerender(<Lobby projects={[]} asks={[]} now={now} onOpen={onOpen} onSetVisibility={vi.fn()} onOpenAsk={vi.fn()} />)
    expect(screen.getByText('접수된 임무 보고가 없습니다')).toBeTruthy()
  })

  it('keeps project cards in a stable path order when report times change', () => {
    const alpha = project('alpha', [run('alpha-run', '2026-10-19T06:00:00.000Z')])
    const beta = project('beta', [run('beta-run', '2026-10-19T07:59:00.000Z')])
    const props = { projects: [beta, alpha], asks: [], now, onOpen: vi.fn(), onSetVisibility: vi.fn(), onOpenAsk: vi.fn() }
    const { rerender } = render(<Lobby {...props} />)
    const order = () => screen.getAllByRole('button', { name: /^(alpha|beta),/ }).map((button) => button.getAttribute('aria-label')?.split(',')[0])

    expect(order()).toEqual(['alpha', 'beta'])
    rerender(<Lobby {...props} projects={[project('alpha', [run('alpha-run', '2026-10-19T07:59:30.000Z')]), project('beta', [run('beta-run', '2026-10-19T06:01:00.000Z')])]} />)
    expect(order()).toEqual(['alpha', 'beta'])
  })

  it('lists projects with active missions before standby projects', () => {
    const resting = { ...project('alpha', [{ ...run('a'), ended_at: '2026-10-19T07:00:00.000Z' }]) }
    render(<Lobby projects={[resting, project('beta', [run('b')])]} asks={[]} now={now} onOpen={vi.fn()} onSetVisibility={vi.fn()} onOpenAsk={vi.fn()} />)
    const groups = screen.getAllByRole('region').map((region) => region.getAttribute('aria-label'))
    expect(groups).toEqual(['진행 중인 임무', '대기 프로젝트'])
    expect(screen.getByRole('region', { name: '대기 프로젝트' }).textContent).toContain('alpha')
  })

  it('keeps long names accessible and renders a project with no runs as a disabled card', () => {
    const longName = 'office-team-reporter-with-a-deliberately-long-project-name'
    const onOpen = vi.fn()
    render(<Lobby projects={[project(longName, [run('long-run')]), project('empty-project', [])]} asks={[]} now={now} onOpen={onOpen} onSetVisibility={vi.fn()} onOpenAsk={vi.fn()} />)

    const namedFloor = screen.getByRole('button', { name: new RegExp(`^${longName},`) })
    expect(namedFloor.textContent).toContain(longName)
    const emptyFloor = screen.getByRole('button', { name: /^empty-project, 아직 보고 없음/ })
    expect((emptyFloor as HTMLButtonElement).disabled).toBe(true)
    expect(emptyFloor.getAttribute('data-status')).toBe('off')
  })

  it('hides and restores projects through the sibling menu and manager', async () => {
    const alpha = project('alpha', [run('a')])
    const beta = project('beta', [run('b')])
    const onSetVisibility = vi.fn().mockResolvedValue(undefined)
    const props = { projects: [alpha, beta], asks: [], now, onOpen: vi.fn(), onSetVisibility, onOpenAsk: vi.fn() }
    const { rerender } = render(<Lobby {...props} />)

    fireEvent.click(screen.getByRole('button', { name: 'alpha 메뉴' }))
    fireEvent.click(screen.getByRole('button', { name: '이 프로젝트 숨기기' }))
    expect(onSetVisibility).toHaveBeenCalledWith(alpha.path, true)
    await waitFor(() => expect(screen.getByRole('button', { name: 'alpha 메뉴' }).getAttribute('aria-expanded')).toBe('false'))
    rerender(<Lobby {...props} projects={[{ ...alpha, hidden: true }, beta]} />)
    expect(screen.queryByRole('button', { name: /^alpha,/ })).toBeNull()
    expect(screen.getByRole('button', { name: /^beta,/ })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '숨긴 프로젝트 1개' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'alpha 다시 표시' }).hasAttribute('disabled')).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'alpha 다시 표시' }))
    expect(onSetVisibility).toHaveBeenLastCalledWith(alpha.path, false)
    rerender(<Lobby {...props} projects={[alpha, beta]} />)
    expect(screen.getByRole('button', { name: /^alpha,/ })).toBeTruthy()
  })

  it('keeps an all-hidden board recoverable from its empty state', () => {
    const alpha = { ...project('alpha', [run('a')]), hidden: true }
    render(<Lobby projects={[alpha]} asks={[]} now={now} onOpen={vi.fn()} onSetVisibility={vi.fn()} onOpenAsk={vi.fn()} />)

    expect(screen.getByText('모든 프로젝트가 숨겨져 있습니다')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '숨긴 프로젝트 1개' }))
    expect(screen.getByRole('button', { name: 'alpha 다시 표시' })).toBeTruthy()
  })

  it('disables duplicate visibility requests and keeps a failed hide available for retry', async () => {
    let rejectRequest!: (error: Error) => void
    const onSetVisibility = vi.fn()
      .mockImplementationOnce(() => new Promise<void>((_resolve, reject) => { rejectRequest = reject }))
      .mockResolvedValue(undefined)
    render(<Lobby projects={[project('alpha', [run('a')])]} asks={[]} now={now} onOpen={vi.fn()} onSetVisibility={onSetVisibility} onOpenAsk={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'alpha 메뉴' }))
    const hide = screen.getByRole('button', { name: '이 프로젝트 숨기기' })
    fireEvent.click(hide)
    expect(hide.hasAttribute('disabled')).toBe(true)
    fireEvent.click(hide)
    expect(onSetVisibility).toHaveBeenCalledTimes(1)

    await act(async () => { rejectRequest(new Error('offline')) })
    expect((await screen.findByRole('alert')).textContent).toContain('프로젝트를 숨기지 못했습니다. offline')
    expect(screen.getByRole('button', { name: /^alpha,/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    await waitFor(() => expect(onSetVisibility).toHaveBeenCalledTimes(2))
    expect(onSetVisibility).toHaveBeenLastCalledWith('/workspace/alpha', true)
  })

  it('keeps a failed restore in the hidden manager and offers retry', async () => {
    const alpha = { ...project('alpha', [run('a')]), hidden: true }
    const onSetVisibility = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
    render(<Lobby projects={[alpha]} asks={[]} now={now} onOpen={vi.fn()} onSetVisibility={onSetVisibility} onOpenAsk={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: '숨긴 프로젝트 1개' }))
    fireEvent.click(screen.getByRole('button', { name: 'alpha 다시 표시' }))
    expect((await screen.findByRole('alert')).textContent).toContain('프로젝트를 다시 표시하지 못했습니다. offline')
    expect(screen.getByRole('button', { name: 'alpha 다시 표시' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    await waitFor(() => expect(onSetVisibility).toHaveBeenCalledTimes(2))
    expect(onSetVisibility).toHaveBeenLastCalledWith(alpha.path, false)
  })

  it('opens pending asks from hidden projects in the lobby', () => {
    const alpha = { ...project('alpha', [run('a')]), hidden: true }
    const ask: AskView = { id: 'ask-hidden', run_id: 'a', question: '배포할까요?', options: ['예', '아니오'], recommended: '예', status: 'pending', answer: null }
    const onOpenAsk = vi.fn()
    render(<Lobby projects={[alpha]} asks={[ask]} now={now} onOpen={vi.fn()} onSetVisibility={vi.fn()} onOpenAsk={onOpenAsk} />)

    fireEvent.click(screen.getByRole('button', { name: /alpha.*배포할까요/ }))
    expect(onOpenAsk).toHaveBeenCalledWith('ask-hidden')
  })

  it('describes the same run the card opens, with chapter, party and ask count', () => {
    const active = { ...run('active', '2026-10-19T07:00:00.000Z'), state: { stage: '리뷰' } }
    const newerEnded = { ...run('ended', '2026-10-19T07:30:00.000Z'), title: '끝난 작업', ended_at: '2026-10-19T07:30:00.000Z', state: { stage: '완료' } }
    const ask: AskView = { id: 'ask-1', run_id: 'active', question: '진행할까요?', options: ['예'], recommended: '예', status: 'pending', answer: null }
    render(<Lobby projects={[project('alpha', [active, newerEnded])]} asks={[ask]} now={now} onOpen={vi.fn()} onSetVisibility={vi.fn()} onOpenAsk={vi.fn()} />)
    const card = screen.getByRole('button', { name: /^alpha,/ })
    expect(card.getAttribute('aria-label')).toBe('alpha, 작업 active, 결재 대기, 3단계 리뷰, 대원 1명, 결재 1건')
    expect(card.textContent).not.toContain('끝난 작업')
  })
})
