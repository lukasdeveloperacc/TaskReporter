import type { ProjectView } from '../../shared/contract.ts'

export type OrderedFloor = { project: ProjectView; floorNumber: number }

/** The run a project card shows and opens: newest active run, else the most recently ended one. */
export function chooseProjectRun(project: ProjectView) {
  const active = project.runs.filter((run) => !run.ended_at)
    .sort((a, b) => Date.parse(b.last_report_at) - Date.parse(a.last_report_at) || b.id.localeCompare(a.id))
  if (active.length) return active[0]
  return [...project.runs].filter((run) => run.ended_at)
    .sort((a, b) => Date.parse(b.ended_at ?? '') - Date.parse(a.ended_at ?? '') || b.id.localeCompare(a.id))[0]
}

/** Quest board ordering: path, then name, ascending; top floor is highest. */
export function orderProjectFloors(projects: ProjectView[]): OrderedFloor[] {
  const ordered = projects.filter((project) => !project.hidden).sort((a, b) => a.path.localeCompare(b.path, 'ko') || a.name.localeCompare(b.name, 'ko'))
  return ordered.map((project, index) => ({ project, floorNumber: ordered.length - index }))
}
