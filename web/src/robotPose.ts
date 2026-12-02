import { Box3, Vector3, type Mesh, type Object3D, type SkinnedMesh } from 'three'

export const ROBOT_SCALE = 0.32
export const PLAYER_RADIUS = 1.05
export const DESK_HALF_X = 0.75
export const DESK_HALF_Z = 0.375
export const DESK_OFFSET_Z = 1.25
export const STATION_WIDTH = 4.8
export const STATION_DEPTH = 5.4

/** Skinning blends bone-transformed vertices, so the union of their bone-local boxes encloses the posed mesh. */
export function robotBounds(model: Object3D) {
  const meshes: { mesh: Mesh; parts: Map<Object3D, Box3> }[] = []
  const point = new Vector3()
  model.traverse((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    const parts = new Map<Object3D, Box3>()
    meshes.push({ mesh, parts })
    const geometry = mesh.geometry
    const skin = mesh as SkinnedMesh
    if (!skin.isSkinnedMesh) {
      if (!geometry.boundingBox) geometry.computeBoundingBox()
      parts.set(mesh, geometry.boundingBox!)
      return
    }
    const { position, skinIndex, skinWeight } = geometry.attributes
    for (let i = 0; i < position.count; i++) {
      for (let j = 0; j < 4; j++) {
        if (!skinWeight.getComponent(i, j)) continue
        const index = skinIndex.getComponent(i, j)
        const bone = skin.skeleton.bones[index]
        let box = parts.get(bone)
        if (!box) { box = new Box3(); parts.set(bone, box) }
        point.fromBufferAttribute(position, i).applyMatrix4(skin.bindMatrix).applyMatrix4(skin.skeleton.boneInverses[index])
        box.expandByPoint(point)
      }
    }
  })
  const part = new Box3()
  const meshBox = new Box3()
  return (out: Box3) => {
    model.parent?.updateWorldMatrix(true, false)
    model.updateMatrixWorld(true)
    out.makeEmpty()
    let low = 0
    for (const { mesh, parts } of meshes) {
      meshBox.makeEmpty()
      for (const [object, bounds] of parts) meshBox.union(part.copy(bounds).applyMatrix4(object.matrixWorld))
      out.union(meshBox)
      // Only parts which could touch the floor need vertex-accurate height, including animated fingers.
      if (meshBox.min.y >= low) continue
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld)
        low = Math.min(low, point.y)
      }
    }
    return -low
  }
}

type Spot = { x: number; z: number }

/** Keep the full posed silhouette in its workstation, between this desk and the previous row's desk. */
export function fitStation(box: Box3, home: Spot, player?: Spot) {
  const minX = home.x - STATION_WIDTH / 2 + 0.05 - box.min.x
  const maxX = home.x + STATION_WIDTH / 2 - 0.05 - box.max.x
  const minZ = home.z - STATION_DEPTH + DESK_OFFSET_Z + DESK_HALF_Z + 0.05 - box.min.z
  const maxZ = home.z + DESK_OFFSET_Z - DESK_HALF_Z - 0.05 - box.max.z
  let x = Math.max(minX, Math.min(maxX, 0))
  let z = Math.max(minZ, Math.min(maxZ, 0))
  if (player && overlapsRobot(player.x - x, player.z - z, box)) {
    const sides = [
      { x: player.x - PLAYER_RADIUS - box.max.x, z }, { x: player.x + PLAYER_RADIUS - box.min.x, z },
      { x, z: player.z - PLAYER_RADIUS - box.max.z }, { x, z: player.z + PLAYER_RADIUS - box.min.z },
    ].filter((p) => p.x >= minX && p.x <= maxX && p.z >= minZ && p.z <= maxZ)
    sides.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))
    if (sides[0]) ({ x, z } = sides[0])
  }
  return { x, z }
}

export function overlapsRobot(x: number, z: number, box: Box3) {
  return x > box.min.x - PLAYER_RADIUS && x < box.max.x + PLAYER_RADIUS
    && z > box.min.z - PLAYER_RADIUS && z < box.max.z + PLAYER_RADIUS
}
