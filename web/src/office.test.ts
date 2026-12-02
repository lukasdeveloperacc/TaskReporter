// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { RunView, Task } from '../../shared/contract.ts'
import { buildOffice, characterFrame, departmentOf, rankOf, type Department, type EmployeeView } from './office.ts'
import { roles } from '../../shared/office-roles.ts'

const now = Date.parse('2026-10-19T12:00:00.000Z')
const makeRun = (patch: Partial<RunView> = {}): RunView => ({
  id: 'run-1', project_path: '/workspace/repo', title: 'Office', doc_path: null,
  doc_accessible: false, state: { stage: '구현', tasks: [] },
  last_report_at: new Date(now).toISOString(), ended_at: null, ...patch,
})
const task = (patch: Partial<Task> & Pick<Task, 'id'>): Task => ({ owner: 'frontend-1', lane: 'build', status: '대기중', ...patch })

const patch3 = (): RunView => makeRun({ state: { stage: '리뷰', tasks: [
  task({ id: 'BUILD-1', owner: 'frontend-1', status: '완료' }),
  task({ id: 'R1-K', owner: 'Karpathy Agent', lane: 'review', status: '완료' }),
  task({ id: 'R1-P', owner: 'Ponytail Agent', lane: 'review', status: '완료' }),
  task({ id: 'R1-I', owner: 'Impeccable Agent', lane: 'review', status: '완료' }),
  task({ id: 'R1-E', owner: 'E2E Agent', lane: 'review', status: '완료' }),
], reviews: [] } })
const patch4 = (): RunView => makeRun({ state: { stage: '수정', tasks: [
  task({ id: 'BUILD-1', owner: 'frontend-1', status: '완료' }),
  task({ id: 'R1-K', owner: 'Karpathy Agent', lane: 'review', status: '완료' }),
  task({ id: 'R1-P', owner: 'Ponytail Agent', lane: 'review', status: '완료' }),
  task({ id: 'R1-I', owner: 'Impeccable Agent', lane: 'review', status: '완료' }),
  task({ id: 'R1-E', owner: 'E2E Agent', lane: 'review', status: '완료' }),
  task({ id: 'FIX-1', owner: 'frontend-1', lane: 'fix', status: '대기중', after: ['R1-I'] }),
], reviews: [
  { round: 1, reviewer: 'Karpathy Agent', verdict: 'PASS' },
  { round: 1, reviewer: 'Ponytail Agent', verdict: 'PASS' },
  { round: 1, reviewer: 'Impeccable Agent', verdict: 'CHANGES_REQUIRED' },
  { round: 1, reviewer: 'E2E Agent', verdict: 'PASS' },
] } })

describe('office roles and employees', () => {
  it('distinguishes completed work, first work, next work, stopped work and missing reports', () => {
    const run = makeRun({ state: { tasks: [
      task({ id: 'done', owner: 'backend-done', status: '완료' }),
      task({ id: 'aggregate', owner: 'backend-done', kind: 'aggregate', status: '대기중' }),
      task({ id: 'first', owner: 'backend-first', status: '대기중' }),
      task({ id: 'prior', owner: 'backend-next', status: '완료' }),
      task({ id: 'next', owner: 'backend-next', status: '대기중' }),
      task({ id: 'stopped', owner: 'backend-stopped', status: '중단' }),
      task({ id: 'unknown', owner: 'backend-unknown', status: undefined }),
    ] } })
    const labels = new Map(buildOffice(run, now).employees.map((employee) => [employee.name, employee.statusLabel]))
    expect(labels.get('backend-done')).toBe('완료 후 대기')
    expect(labels.get('backend-first')).toBe('시작 대기')
    expect(labels.get('backend-next')).toBe('다음 작업 대기')
    expect(labels.get('backend-stopped')).toBe('작업 중단')
    expect(labels.get('backend-unknown')).toBe('업무 미보고')
    expect(labels.get('leader')).toBe('업무 미보고')
    expect(buildOffice({ ...run, ended_at: new Date(now).toISOString() }, now).employees.every((employee) => employee.statusLabel === '업무 종료')).toBe(true)
  })

  it('maps known and unknown owners, ranks, and stable character frames', () => {
    expect(departmentOf('backend-1')).toBe('백엔드팀')
    expect(departmentOf('Karpathy Agent')).toBe('감사팀')
    expect(departmentOf('reviewer-lead')).toBe('감사팀')
    expect(departmentOf('plan-architect')).toBe('회의실')
    expect(departmentOf('designer-1')).toBe('임시 자리')
    expect(departmentOf('Planner', 'plan')).toBe('회의실')
    expect(rankOf('claude-haiku-4')).toBe('신입사원')
    expect(rankOf('claude-sonnet')).toBe('대리')
    expect(rankOf('claude-opus')).toBe('과장')
    expect(rankOf('gpt-6-luna')).toBe('신입사원')
    expect(rankOf('gpt-6.1-sol')).toBe('대리')
    expect(characterFrame('backend-1')).toEqual(characterFrame('backend-1'))
  })

  it('creates reviewer characters from reviews without tasks', () => {
    const run = makeRun({ state: { reviews: [{ round: 1, reviewer: 'Karpathy Agent', verdict: 'PASS' }] } })
    expect(buildOffice(run, now).employees.find(({ name }) => name === 'Karpathy Agent')).toMatchObject({ department: '감사팀', state: 'idle' })
  })

  it('shows temporary owner labels, task elapsed time, away threshold, and ended staff', () => {
    const run = makeRun({ state: { tasks: [task({ id: 'T-1', owner: 'designer-1', status: '진행중', title: '화면 점검', started: new Date(now - 17 * 60_000).toISOString(), model: 'haiku' })] } })
    const employee = buildOffice(run, now).employees.find(({ name }) => name === 'designer-1')!
    expect(employee.department).toBe('임시 자리')
    expect(employee.rank).toBe('신입사원')
    expect(employee.task?.elapsedMin).toBe(17)
    expect(employee.state).toBe('typing')
    expect(buildOffice({ ...run, last_report_at: new Date(now - 29 * 60_000).toISOString() }, now).employees.find(({ name }) => name === 'designer-1')?.state).toBe('typing')
    expect(buildOffice({ ...run, last_report_at: new Date(now - 31 * 60_000).toISOString() }, now).employees.find(({ name }) => name === 'designer-1')?.state).toBe('away')
    expect(buildOffice({ ...run, ended_at: new Date(now).toISOString() }, now).employees.find(({ name }) => name === 'designer-1')?.state).toBe('gone')
  })

  it('keeps the reported model id separately from rank and leaves unknown models unranked', () => {
    const run = makeRun({ state: { tasks: [
      task({ id: 'C', owner: 'backend-1', status: '완료', model: 'claude-3-7-sonnet-20250219', effort: 'high' }),
      task({ id: 'X', owner: 'backend-2', status: '완료', model: 'gpt-5.3-codex' }),
      task({ id: 'N', owner: 'designer-1', status: '완료' }),
    ] } })
    const employees = buildOffice(run, now).employees
    expect(employees.find(({ name }) => name === 'backend-1')).toMatchObject({ model: 'claude-3-7-sonnet-20250219', effort: 'high', rank: '대리' })
    expect(employees.find(({ name }) => name === 'backend-2')).toMatchObject({ model: 'gpt-5.3-codex', rank: null })
    expect(employees.find(({ name }) => name === 'designer-1')).toMatchObject({ model: null, rank: null })
  })

  it('uses active-task metadata over idle metadata and retains stale active-task values', () => {
    const active = makeRun({ state: { tasks: [
      task({ id: 'OLD', owner: 'backend-1', status: '완료', model: 'claude-3-7-sonnet-20250219', effort: 'low' }),
      task({ id: 'NOW', owner: 'backend-1', status: '진행중', effort: 'high' }),
    ] } })
    expect(buildOffice(active, now).employees.find(({ name }) => name === 'backend-1')).toMatchObject({ model: null, effort: 'high', state: 'typing' })

    const stale = makeRun({ last_report_at: new Date(now - 31 * 60_000).toISOString(), state: { tasks: [
      task({ id: 'STALE', owner: 'frontend-1', status: '진행중', model: 'gpt-5.3-codex' }),
    ] } })
    expect(buildOffice(stale, now).employees.find(({ name }) => name === 'frontend-1')).toMatchObject({ model: 'gpt-5.3-codex', effort: null, state: 'away' })
  })

  it('selects the latest completed task deterministically without replacing the active task', () => {
    const completed = [
      task({ id: 'LATE', owner: 'backend-1', status: '완료', title: '최근 완료', finished: '2026-10-19T11:00:00.000Z' }),
      task({ id: 'EARLIER', owner: 'backend-1', status: '완료', title: '이전 완료', finished: '2026-10-19T10:00:00.000Z' }),
      task({ id: 'BAD-B', owner: 'frontend-1', status: '완료', title: '', finished: 'invalid' }),
      task({ id: 'BAD-A', owner: 'frontend-1', status: '완료', title: '날짜 없음' }),
      task({ id: 'EMPTY-TITLE', owner: 'document-1', status: '완료', title: '', finished: '2026-10-19T11:00:00.000Z' }),
      task({ id: 'SAME-B', owner: 'reviewer-lead', status: '완료', title: '동률 B', finished: '2026-10-19T10:00:00.000Z' }),
      task({ id: 'SAME-A', owner: 'reviewer-lead', status: '완료', title: '동률 A', finished: '2026-10-19T10:00:00.000Z' }),
      task({ id: 'STOPPED', owner: 'qa-1', status: '중단', title: '중단한 작업', finished: '2026-10-19T11:00:00.000Z' }),
      task({ id: 'ACTIVE', owner: 'backend-1', status: '진행중', title: '현재 진행' }),
    ]
    const employees = buildOffice(makeRun({ state: { tasks: completed } }), now).employees
    expect(employees.find(({ name }) => name === 'backend-1')).toMatchObject({ task: { id: 'ACTIVE', title: '현재 진행' }, lastCompletedTask: { id: 'LATE', title: '최근 완료' }, state: 'typing' })
    expect(employees.find(({ name }) => name === 'frontend-1')?.lastCompletedTask).toEqual({ id: 'BAD-A', title: '날짜 없음' })
    expect(employees.find(({ name }) => name === 'reviewer-lead')?.lastCompletedTask).toEqual({ id: 'SAME-A', title: '동률 A' })
    expect(employees.find(({ name }) => name === 'document-1')?.lastCompletedTask).toEqual({ id: 'EMPTY-TITLE', title: 'EMPTY-TITLE' })
    expect(employees.find(({ name }) => name === 'qa-1')?.lastCompletedTask).toBeUndefined()
  })
})
