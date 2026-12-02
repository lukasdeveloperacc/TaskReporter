import { STALE_MS, type RunView, type Task } from '../../shared/contract.ts'
import { actorAssignments, departmentOf, type Department } from '../../shared/office-roles.ts'
import { roles } from '../../shared/office-roles.ts'
export type { Department } from '../../shared/office-roles.ts'

export type EmployeeState = 'typing' | 'idle' | 'away' | 'gone'
export type EmployeeView = {
  name: string
  department: Department
  deskIndex: number
  model: string | null
  rank: string | null
  effort: string | null
  frame: [number, number]
  task?: { id: string; title: string; elapsedMin: number }
  lastCompletedTask?: { id: string; title: string }
  state: EmployeeState
  statusLabel: string
}
export type OfficeView = { employees: EmployeeView[] }

export { departmentOf }

export const unitName = (department: string) => department === '부장석' ? '지휘부' : department

export function rankOf(model?: string): string | null {
  if (!model) return null
  return roles.ranks.find(({ match }) => model.toLowerCase().includes(match))?.rank ?? null
}

export function characterFrame(name: string): [number, number] {
  let hash = 2166136261
  for (const char of name) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  const index = (hash >>> 0) % 14
  return [index % 2, 5 + Math.floor(index / 2)]
}

const active = (run: RunView) => run.ended_at === null
const taskTitle = (task: Task) => task.title || task.id

export function buildOffice(run: RunView, now: number): OfficeView {
  const tasks = run.state.tasks ?? []
  const byName = actorAssignments(tasks)
  for (const review of run.state.reviews ?? []) byName.set(review.reviewer, byName.get(review.reviewer) ?? {})

  const deskCounts = new Map<Department, number>()
  return {
    employees: [...byName].map(([name, assignment]) => {
      const department = departmentOf(name, assignment.lane)
      const deskIndex = deskCounts.get(department) ?? 0
      deskCounts.set(department, deskIndex + 1)
      const startedAt = assignment.task?.started ? Date.parse(assignment.task.started) : Number.NaN
      const elapsed = Number.isFinite(startedAt) ? Math.max(0, Math.floor((now - startedAt) / 60_000)) : 0
      const state: EmployeeState = !active(run) ? 'gone' : now - Date.parse(run.last_report_at) > STALE_MS ? 'away' : assignment.task ? 'typing' : 'idle'
      const ownedTasks = tasks.filter((task) => task.owner === name && task.kind !== 'aggregate')
      const waiting = ownedTasks.some((task) => task.status === '대기중')
      const idleLabel = waiting ? assignment.lastCompletedTask ? '다음 작업 대기' : '시작 대기'
        : assignment.lastCompletedTask ? '완료 후 대기'
        : ownedTasks.some((task) => task.status === '중단') ? '작업 중단' : '업무 미보고'
      return {
        name, department, deskIndex, model: assignment.model ?? null, rank: rankOf(assignment.model), effort: assignment.effort ?? null,
        frame: characterFrame(name),
        ...(assignment.task ? { task: { id: assignment.task.id, title: taskTitle(assignment.task), elapsedMin: elapsed } } : {}),
        ...(assignment.lastCompletedTask ? { lastCompletedTask: { id: assignment.lastCompletedTask.id, title: taskTitle(assignment.lastCompletedTask) } } : {}),
        state,
        statusLabel: state === 'typing' ? '작업 중' : state === 'away' ? '자리 비움' : state === 'gone' ? '업무 종료' : idleLabel,
      }
    }),
  }
}
