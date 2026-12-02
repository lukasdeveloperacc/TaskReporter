import { Group, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { DESK_FLIGHT_MS, nearestDesk, poseDeskItem } from './deskKick.ts'

it('reaches the closest tabletop from its side or front and misses distant furniture', () => {
  const desks = [{ name: 'left', x: -3, z: 0 }, { name: 'right', x: 0, z: 0 }]
  expect(nearestDesk(desks, { x: 2, z: 0 })).toBe(desks[1])
  expect(nearestDesk(desks, { x: -3, z: 1.8 })).toBe(desks[0])
  expect(nearestDesk(desks, { x: 0, z: 3 })).toBeUndefined()
})

it('launches loose props away from the kick and restores their exact local transforms', () => {
  const prop = new Group()
  poseDeskItem(prop, 160, Math.PI / 2, 1.05)
  expect(prop.position.x).toBeGreaterThan(0.5)
  expect(prop.position.y).toBeGreaterThan(1.5)
  expect(Math.abs(prop.rotation.z)).toBeGreaterThan(1)
  poseDeskItem(prop, DESK_FLIGHT_MS + 100, Math.PI / 2, 1.05)
  expect(prop.position.length()).toBe(0)
  expect(new Vector3(prop.rotation.x, prop.rotation.y, prop.rotation.z).length()).toBe(0)
})
