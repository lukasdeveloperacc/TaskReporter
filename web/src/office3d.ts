import type { Review } from '../../shared/contract.ts'
import { roles } from '../../shared/office-roles.ts'
import { STATION_DEPTH, STATION_WIDTH } from './robotPose.ts'
import { unitName, type EmployeeView } from './office.ts'

/** Clip names inside web/public/models/robot.glb (three.js RobotExpressive, CC0). */
export type NpcClip = 'Idle' | 'Walking' | 'Wave' | 'ThumbsUp' | 'Yes' | 'No' | 'Sitting'
export type NpcBehavior = { clip: NpcClip; wander: boolean; screenOn: boolean; emote: string }

/** Only reported facts drive motion: nothing animates as "busy" unless the report says so. */
export function npcBehavior(member: EmployeeView, { verdict, askPending, reducedMotion = false }: { verdict?: Review['verdict']; askPending: boolean; reducedMotion?: boolean }): NpcBehavior {
  const still = (clip: NpcClip) => reducedMotion ? 'Idle' : clip
  if (member.state === 'gone') return { clip: still('Sitting'), wander: false, screenOn: false, emote: '퇴근' }
  if (askPending && member.name === 'leader') return { clip: still('Wave'), wander: false, screenOn: member.state === 'typing', emote: '!' }
  if (member.state === 'typing') return { clip: 'Idle', wander: false, screenOn: true, emote: '···' }
  if (member.state === 'away') return { clip: still('Sitting'), wander: false, screenOn: false, emote: '?' }
  if (verdict === 'PASS') return { clip: still('Yes'), wander: false, screenOn: false, emote: '✓' }
  if (verdict === 'CHANGES_REQUIRED') return { clip: still('No'), wander: false, screenOn: false, emote: '✕' }
  if (member.lastCompletedTask) return { clip: still('ThumbsUp'), wander: false, screenOn: false, emote: '✓' }
  return { clip: reducedMotion ? 'Idle' : 'Walking', wander: !reducedMotion, screenOn: false, emote: 'z' }
}

export type DeskSpot = { name: string; x: number; z: number }
export type Zone = { key: string; name: string; color: string; x: number; z: number; width: number; depth: number; desks: DeskSpot[] }

const MAX_DESKS_PER_ROW = 4
// Near-square desk grid: 1-2 → one row, 3-4 → 2×2, 5-9 → 3 wide, more → 4 wide.
const perRow = (count: number) => Math.min(MAX_DESKS_PER_ROW, Math.ceil(Math.sqrt(count)))
const ZONES_PER_ROW = 3
const ZONE_PADDING = 1.2

/** Department zones in roles.json order, only for departments with members, laid out on a centered grid. */
export function layoutZones(members: Pick<EmployeeView, 'name' | 'department'>[]): Zone[] {
  const used = roles.departments.filter(({ key }) => members.some((member) => member.department === key))
  const sized = used.map((department) => {
    const names = members.filter((member) => member.department === department.key).map(({ name }) => name)
    const cols = perRow(names.length)
    const rows = Math.ceil(names.length / cols)
    return { department, names, cols, rows, width: cols * STATION_WIDTH + ZONE_PADDING, depth: rows * STATION_DEPTH + ZONE_PADDING }
  })
  const cell = { width: Math.max(...sized.map(({ width }) => width), 0) + 1, depth: Math.max(...sized.map(({ depth }) => depth), 0) + 1 }
  const columns = Math.min(ZONES_PER_ROW, sized.length)
  const rowCount = Math.ceil(sized.length / ZONES_PER_ROW)
  return sized.map(({ department, names, cols, rows, width, depth }, index) => {
    const x = ((index % ZONES_PER_ROW) - (columns - 1) / 2) * cell.width
    const z = (Math.floor(index / ZONES_PER_ROW) - (rowCount - 1) / 2) * cell.depth
    return {
      key: department.key, name: unitName(department.name), color: department.color, x, z, width, depth,
      desks: names.map((name, i) => ({
        name,
        x: x + ((i % cols) - (cols - 1) / 2) * STATION_WIDTH,
        z: z + (Math.floor(i / cols) - (rows - 1) / 2) * STATION_DEPTH,
      })),
    }
  })
}

export type Strike = 'punch' | 'kick'
export type Impact = Strike | 'shoot'
const IMPACT_REACTIONS: Record<Impact, string> = { punch: '아야!', kick: '으악!', shoot: '피격!' }

/** What a member says when the player hits them: only reported facts, never invented progress. */
export function npcReply(member: EmployeeView, { strike, verdict, askPending, todos = [] }: { strike: Impact; verdict?: Review['verdict']; askPending: boolean; todos?: { done?: boolean }[] }): string {
  const ouch = IMPACT_REACTIONS[strike]
  const review = verdict === 'PASS' ? ' 리뷰 승인받았습니다.' : verdict === 'CHANGES_REQUIRED' ? ' 리뷰에서 반려됐습니다.' : ''
  const last = member.lastCompletedTask ? ` 마지막으로 「${member.lastCompletedTask.title}」 완료했습니다.` : ''
  if (askPending && member.name === 'leader') return `${ouch} 사령관 결재 대기 중입니다.${review}`
  if (member.state === 'typing' && member.task) {
    const progress = todos.length ? ` (TODO ${todos.filter(({ done }) => done).length}/${todos.length})` : ''
    return `${ouch} 「${member.task.title || member.task.id}」 수행 중입니다${progress}.${review}`
  }
  if (member.state === 'away') return `${ouch} 추가 보고가 없어 현재 상황은 미확인입니다.${review}`
  if (member.state === 'gone') return `${ouch} 이번 임무는 종료됐습니다.${last}${review}`
  return `${ouch} 지금은 ${member.statusLabel} 상태입니다.${last}${review}`
}
