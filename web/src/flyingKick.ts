import type { Object3D } from 'three'

/** WalkJump animates the detached boots in sync with the legs. Tip the whole pose around the hips. */
export function poseFlyingKick(body: Object3D, phase: number) {
  const arc = Math.sin(Math.PI * Math.max(0, Math.min(1, (phase - 0.15) / 0.65))) ** 2
  const pitch = -0.86 * arc
  const hipHeight = 0.65
  body.rotation.x = pitch
  body.position.set(0, 0.46 * arc + hipHeight * (1 - Math.cos(pitch)), -hipHeight * Math.sin(pitch))
}
