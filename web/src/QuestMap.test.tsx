// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { chapterOf, QuestMap } from './QuestMap.tsx'

describe('QuestMap', () => {
  it('reads the stage word and keeps the reported detail', () => {
    expect(chapterOf('구현 1단계 마무리')).toEqual({ index: 1, stopped: false, detail: '1단계 마무리' })
    expect(chapterOf('리뷰')).toEqual({ index: 2, stopped: false, detail: '' })
    expect(chapterOf('중단 사용자 요청')).toEqual({ index: -1, stopped: true, detail: '사용자 요청' })
    expect(chapterOf(undefined)).toEqual({ index: -1, stopped: false, detail: '' })
    expect(chapterOf('알 수 없음')).toEqual({ index: -1, stopped: false, detail: '알 수 없음' })
  })

  it('marks the current stage and completes every stage at 완료', () => {
    const { rerender } = render(<QuestMap stage="리뷰 2차" ended={false} />)
    expect(screen.getByRole('listitem', { current: 'step' }).textContent).toContain('리뷰')
    expect(screen.getByText(/3단계 · 리뷰/).textContent).toContain('2차')

    rerender(<QuestMap stage="인수인계" ended={false} />)
    expect(screen.queryByRole('listitem', { current: 'step' })).toBeNull()
    expect(screen.getByText('인수인계')).toBeTruthy()

    rerender(<QuestMap ended={false} />)
    expect(screen.getByText('단계 미보고')).toBeTruthy()

    rerender(<QuestMap stage="완료" ended />)
    expect(screen.queryByRole('listitem', { current: 'step' })).toBeNull()
    expect(screen.getByText('임무 완료')).toBeTruthy()

    rerender(<QuestMap stage="중단" ended />)
    expect(screen.getByText('임무 중단')).toBeTruthy()
    expect(screen.queryByRole('listitem', { current: 'step' })).toBeNull()
    expect(screen.queryByText('현재 단계')).toBeNull()
  })
})
