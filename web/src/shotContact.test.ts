import { Box3, Object3D, Ray, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { nearestShotHit } from './shotContact.ts'

function robot(x: number, y: number, z: number) {
  const body = new Object3D()
  body.userData.footprint = new Box3(
    new Vector3(x - 0.4, y, z - 0.4),
    new Vector3(x + 0.4, y + 1.5, z + 0.4),
  )
  return body
}

it('hits only the first robot within the traveled segment', () => {
  const anchors = new Map([
    ['npc:far', robot(0, 0, 4)], ['npc:near', robot(0, 0, 2)],
    ['npc:to-the-side', robot(1, 0, 1)], ['npc:behind', robot(0, 0, -1)],
    ['npc:too-high', robot(0, 2, 1)], ['player', robot(0, 0, 0)],
  ])
  const ray = new Ray(new Vector3(0, 0.7, 0), new Vector3(0, 0, 1))
  expect(nearestShotHit(anchors, ray, 1)).toBeNull()
  expect(nearestShotHit(anchors, ray, 5)).toBe('near')
})

it('detects a robot already touching the start of the segment', () => {
  const anchors = new Map([['npc:near', robot(0, 0, 1)]])
  const ray = new Ray(new Vector3(0, 0.7, 1), new Vector3(0, 0, 1))
  expect(nearestShotHit(anchors, ray, 0.1)).toBe('near')
})
