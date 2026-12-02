// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { RunView } from '../../shared/contract.ts'
import { Party } from './Party.tsx'

// WebGL is unavailable in jsdom; the stub keeps the contract Party relies on.
vi.mock('./Office3D.tsx', () => ({
  default: ({ members, blocked, onSelect, onClose }: { members: { name: string }[]; blocked: boolean; onSelect: (name: string, trigger: HTMLElement | null) => void; onClose: () => void }) =>
    <div role="dialog" aria-label="3D 지휘통제실" data-blocked={blocked}>
      {members.map(({ name }) => <button key={name} type="button" onClick={(event) => onSelect(name, event.currentTarget)}>{`3D ${name}`}</button>)}
      <button type="button" onClick={onClose}>3D 닫기</button>
    </div>,
}))

const now = Date.parse('2026-10-19T12:00:00.000Z')
const run: RunView = {
  id: 'run-1', project_path: '/workspace/repo', title: '현황판 임무', doc_path: null, doc_accessible: false,
  last_report_at: new Date(now).toISOString(), ended_at: null,
  state: {
    stage: '구현',
    tasks: [
      { id: 'PLAN', owner: 'leader', lane: 'plan', status: '완료', title: '계획 세우기', model: 'claude-opus-5-5' },
      { id: 'FE-1', owner: 'frontend-1', lane: 'build', status: '진행중', title: '지도 화면', started: new Date(now - 60_000).toISOString(), model: 'claude-sonnet-5-5', effort: 'high', todos: [{ id: 'a', done: true }, { id: 'b' }, { id: 'c' }, { id: 'd' }] },
    ],
    reviews: [{ round: 1, reviewer: 'Karpathy Agent', verdict: 'CHANGES_REQUIRED' }, { round: 2, reviewer: 'Karpathy Agent', verdict: 'PASS' }],
  },
}

describe('Party', () => {
  it('shows working members first with TODO progress, model, effort and latest verdict', () => {
    render(<Party run={run} now={now} />)
    const cards = screen.getAllByRole('button', { name: /자세히 보기/ })
    expect(cards[0].getAttribute('data-employee')).toBe('frontend-1')
    expect(cards[0].textContent).toContain('지도 화면')
    expect(cards[0].textContent).toContain('TODO 1/4')
    expect(cards[0].textContent).toContain('claude-sonnet-5-5')
    expect(cards[0].textContent).toContain('노력 · high')
    const leader = screen.getByRole('button', { name: '지휘관 · leader 자세히 보기' })
    expect(leader.textContent).toContain('노력 · 미보고')
    expect(screen.getByRole('button', { name: 'Karpathy Agent 자세히 보기' }).textContent).toContain('승인 R2')
  })

  it('opens the member report and returns focus to the card on Escape', async () => {
    render(<Party run={run} now={now} />)
    const card = screen.getByRole('button', { name: 'frontend-1 자세히 보기' })
    fireEvent.click(card)
    const dialog = screen.getByRole('dialog', { name: 'frontend-1 업무' })
    expect(within(dialog).getByRole('tab', { name: /현재 업무/ })).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: '닫기' })))
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(card))
  })

  it('closes on Escape after focus leaves the dialog and on a backdrop press', async () => {
    render(<Party run={run} now={now} />)
    fireEvent.click(screen.getByRole('button', { name: 'frontend-1 자세히 보기' }))
    ;(document.activeElement as HTMLElement).blur()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'frontend-1 자세히 보기' }))
    fireEvent.mouseDown(screen.getByRole('dialog').parentElement!)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens the 3D view, shows a member picked there, and returns focus when closed', async () => {
    render(<Party run={run} now={now} />)
    const watch = screen.getByRole('button', { name: '지휘통제실 · 3D' })
    fireEvent.click(watch)
    fireEvent.click(await screen.findByRole('button', { name: '3D frontend-1' }))
    expect(screen.getByRole('dialog', { name: 'frontend-1 업무' })).toBeTruthy()
    expect(screen.getByRole('dialog', { name: '3D 지휘통제실' }).getAttribute('data-blocked')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: '닫기' }))
    await waitFor(() => expect(document.activeElement?.textContent).toBe('3D frontend-1'))
    fireEvent.click(screen.getByRole('button', { name: '3D 닫기' }))
    expect(screen.queryByRole('dialog', { name: '3D 지휘통제실' })).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(watch))
  })
})
