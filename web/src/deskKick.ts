import type { Object3D } from 'three'
import type { DeskSpot } from './office3d.ts'
import { DESK_HALF_X, DESK_HALF_Z, PLAYER_RADIUS } from './robotPose.ts'

export type DeskKick = { at: number; angle: number }
export const DESK_FLIGHT_MS = 800

export function nearestDesk(desks: DeskSpot[], from: { x: number; z: number }) {
  let closest: DeskSpot | undefined
  let best = PLAYER_RADIUS + 0.55
  for (const desk of desks) {
    const dx = Math.max(0, Math.abs(from.x - desk.x) - DESK_HALF_X)
    const dz = Math.max(0, Math.abs(from.z - desk.z) - DESK_HALF_Z)
    const distance = Math.hypot(dx, dz)
    if (distance < best) { closest = desk; best = distance }
  }
  return closest
}

export function poseDeskItem(item: Object3D, elapsed: number, angle: number, strength: number) {
  const t = Math.max(0, Math.min(1, elapsed / DESK_FLIGHT_MS))
  // The props scatter, bounce once, then settle back at their individual pivots.
  const arc = Math.abs(Math.sin(t * Math.PI * 2)) * (1 - t)
  const drift = 4 * t * (1 - t) * strength
  item.position.set(Math.sin(angle) * drift, arc * strength * 2.4, Math.cos(angle) * drift)
  item.rotation.set(arc * 1.9 * Math.cos(angle), arc * strength, -arc * 1.9 * Math.sin(angle))
}
