import { readFile } from 'node:fs/promises'
import { AnimationMixer, Group, LoopOnce, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { expect, it } from 'vitest'
import { poseFlyingKick } from './flyingKick.ts'

it('extends the boot above hip height in flight, keeps it at the ankle, then lands', async () => {
  const bytes = await readFile('web/public/models/robot.glb')
  const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
  scene.scale.setScalar(0.32)
  const body = new Group().add(scene)
  const mixer = new AnimationMixer(scene)
  const clip = animations.find(({ name }) => name === 'WalkJump')!
  const action = mixer.clipAction(clip)
  action.clampWhenFinished = true
  action.setLoop(LoopOnce, 1).play()
  const joint = (name: string) => scene.getObjectByName(name)!.getWorldPosition(new Vector3())
  for (let i = 0; i <= 50; i++) {
    const phase = i / 50
    mixer.setTime(clip.duration * phase)
    poseFlyingKick(body, phase)
    const boot = joint('FootR')
    expect(boot.distanceTo(joint('LowerLegR_end'))).toBeLessThan(0.02)
    if (i === 23) {
      const hip = joint('UpperLegR')
      expect(boot.y).toBeGreaterThan(hip.y)
      expect(boot.z - hip.z).toBeGreaterThan(0.4)
      expect(joint('FootL').y).toBeGreaterThan(0.65)
    }
    if (i === 0 || i === 50) expect(boot.y).toBeCloseTo(0.008, 2)
  }
})
