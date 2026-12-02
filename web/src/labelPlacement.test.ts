import { expect, it } from 'vitest'
import { placeLabel } from './labelPlacement.ts'

it('fits both speakers when their anchors coincide near the edge, then hides a colliding name tag', () => {
  const viewport = { width: 320, height: 220 }
  const bubble = { x: -30, y: 8, width: 170, height: 65 }
  const reserved: Parameters<typeof placeLabel>[1] = []
  const player = placeLabel(bubble, reserved, viewport, true)!
  const member = placeLabel(bubble, reserved, viewport, true)!
  expect(player.x).toBe(0)
  expect(member.y).toBeGreaterThan(player.y + player.height)
  expect(member.y + member.height).toBeLessThanOrEqual(viewport.height)
  expect(placeLabel(bubble, reserved, viewport, false)).toBeUndefined()
})

it('moves the report below the HUD when its projected anchor is covered', () => {
  const hud = { x: 10, y: 10, width: 250, height: 85 }
  const bubble = { x: 65, y: 35, width: 180, height: 60 }
  const report = placeLabel(bubble, [hud], { width: 360, height: 240 }, true)!
  expect(report.y).toBeGreaterThan(hud.y + hud.height)
})
