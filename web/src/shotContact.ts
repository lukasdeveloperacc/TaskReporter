import { Box3, Vector3, type Object3D, type Ray } from 'three'

export function nearestShotHit(anchors: ReadonlyMap<string, Object3D | Vector3>, ray: Ray, reach: number) {
  const bounds = new Box3()
  const point = new Vector3()
  let target: string | null = null
  for (const [key, anchor] of anchors) {
    if (!key.startsWith('npc:') || anchor instanceof Vector3 || !anchor.userData.footprint) continue
    bounds.copy(anchor.userData.footprint).expandByScalar(0.09)
    const contact = bounds.containsPoint(ray.origin) ? ray.origin : ray.intersectBox(bounds, point)
    if (!contact) continue
    const distance = contact.distanceTo(ray.origin)
    if (distance <= reach) {
      reach = distance
      target = key.slice(4)
    }
  }
  return target
}
