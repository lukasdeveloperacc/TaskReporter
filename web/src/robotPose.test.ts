import { readFileSync } from 'node:fs'
import { AnimationMixer, Box3, Group, LoopOnce, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { expect, it } from 'vitest'
import { DESK_HALF_Z, DESK_OFFSET_Z, fitStation, overlapsRobot, ROBOT_SCALE, robotBounds, STATION_DEPTH, STATION_WIDTH } from './robotPose.ts'
import { poseFlyingKick } from './flyingKick.ts'

it('grounds the real posed meshes and keeps falls behind the desk at different headings', async () => {
  const bytes = readFileSync('web/public/models/robot.glb')
  const { animations, scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
  scene.scale.setScalar(ROBOT_SCALE)
  const body = new Group().add(scene)
  const root = new Group().add(body)
  const mixer = new AnimationMixer(scene)
  const measure = robotBounds(scene)
  const bounds = new Box3()
  const home = { x: 2, z: -3 }
  for (const name of ['Idle', 'Walking', 'Running', 'Sitting', 'Wave', 'Yes', 'No', 'ThumbsUp', 'Death', 'Punch', 'WalkJump']) {
    const clip = animations.find((clip) => clip.name === name)!
    const action = mixer.clipAction(clip)
    action.clampWhenFinished = true
    action.setLoop(LoopOnce, 1).reset().play()
    for (const angle of name === 'Death' ? [0, 0.8, 1.6, 2.4, Math.PI] : [0.8]) {
      root.rotation.y = angle
      for (let i = 0; i <= 36; i++) {
        const phase = i / 36
        mixer.setTime(clip.duration * phase)
        poseFlyingKick(body, name === 'WalkJump' ? phase : 0)
        const push = name === 'Death' ? 1.1 * Math.sin(Math.PI * phase) : 0
        root.position.set(home.x - Math.sin(angle) * push, 0, home.z - Math.cos(angle) * push)
        const lift = measure(bounds)
        const shift = fitStation(bounds, home)
        root.position.add(new Vector3(shift.x, lift, shift.z))
        root.updateMatrixWorld(true)
        const actual = new Box3().setFromObject(scene, true)
        expect(actual.min.y, name).toBeGreaterThanOrEqual(-1e-5)
        if (lift > 0) expect(actual.min.y, name).toBeCloseTo(0, 5)
        expect(actual.max.z, name).toBeLessThan(home.z + DESK_OFFSET_Z - DESK_HALF_Z)
        expect(actual.min.z, name).toBeGreaterThan(home.z - STATION_DEPTH + DESK_OFFSET_Z + DESK_HALF_Z)
        expect(actual.min.x, name).toBeGreaterThan(home.x - STATION_WIDTH / 2)
        expect(actual.max.x, name).toBeLessThan(home.x + STATION_WIDTH / 2)
      }
    }
    action.stop()
  }
})

it('keeps a walking colleague off a stationary player while staying in the workstation', () => {
  const bounds = new Box3(new Vector3(-0.4, 0, -0.3), new Vector3(0.6, 1.4, 0.4))
  const player = { x: 1.45, z: 0 }
  expect(overlapsRobot(player.x, player.z, bounds)).toBe(true)
  const shift = fitStation(bounds, { x: 0, z: 0 }, player)
  bounds.translate(new Vector3(shift.x, 0, shift.z))
  expect(overlapsRobot(player.x, player.z, bounds)).toBe(false)
})
