import { describe, expect, it } from 'vitest'
import type { EmployeeView } from './office.ts'
import { layoutZones, npcBehavior } from './office3d.ts'

const member = (patch: Partial<EmployeeView>) => ({ name: 'frontend-1', department: '프론트엔드팀', state: 'idle', ...patch }) as EmployeeView

describe('npcBehavior', () => {
  it('only shows work when the report says so', () => {
    expect(npcBehavior(member({ state: 'typing' }), { askPending: false })).toMatchObject({ screenOn: true, wander: false })
    expect(npcBehavior(member({ state: 'idle' }), { askPending: false })).toMatchObject({ clip: 'Walking', wander: true, screenOn: false })
    expect(npcBehavior(member({ state: 'gone' }), { askPending: true })).toMatchObject({ clip: 'Sitting', emote: '퇴근' })
  })

  it('maps verdicts, pending asks and finished work to reactions', () => {
    expect(npcBehavior(member({}), { askPending: false, verdict: 'PASS' }).clip).toBe('Yes')
    expect(npcBehavior(member({}), { askPending: false, verdict: 'CHANGES_REQUIRED' }).clip).toBe('No')
    expect(npcBehavior(member({ lastCompletedTask: { title: 'x' } as EmployeeView['lastCompletedTask'] }), { askPending: false }).clip).toBe('ThumbsUp')
    expect(npcBehavior(member({ name: 'leader' }), { askPending: true })).toMatchObject({ clip: 'Wave', emote: '!' })
    expect(npcBehavior(member({}), { askPending: true }).clip).toBe('Walking')
  })

  it('stays still under reduced motion', () => {
    for (const state of ['typing', 'idle', 'away', 'gone'] as const) {
      expect(npcBehavior(member({ state }), { askPending: false, reducedMotion: true })).toMatchObject({ clip: 'Idle', wander: false })
    }
  })
})

describe('layoutZones', () => {
  it('gives every member one desk inside its department zone without overlaps', () => {
    const members = [
      ...Array.from({ length: 11 }, (_, i) => member({ name: `backend-${i}`, department: '백엔드팀' })),
      member({ name: 'leader', department: '부장석' }),
      member({ name: 'frontend-1' }),
    ]
    const zones = layoutZones(members)
    expect(zones.map(({ key }) => key)).toEqual(['부장석', '백엔드팀', '프론트엔드팀'])
    const desks = zones.flatMap((zone) => zone.desks.map((desk) => ({ zone, desk })))
    expect(desks.map(({ desk }) => desk.name).sort()).toEqual(members.map(({ name }) => name).sort())
    expect(new Set(desks.map(({ desk }) => `${desk.x},${desk.z}`)).size).toBe(desks.length)
    for (const { zone, desk } of desks) {
      expect(Math.abs(desk.x - zone.x)).toBeLessThan(zone.width / 2)
      expect(Math.abs(desk.z - zone.z)).toBeLessThan(zone.depth / 2)
    }
    const backend = zones.find(({ key }) => key === '백엔드팀')!
    expect(new Set(backend.desks.map(({ x }) => x)).size).toBe(4)
  })

  it('returns nothing for an empty party', () => {
    expect(layoutZones([])).toEqual([])
  })
})
