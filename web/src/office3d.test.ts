import { describe, expect, it } from 'vitest'
import type { EmployeeView } from './office.ts'
import { layoutZones, npcBehavior, npcReply } from './office3d.ts'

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
    expect(zones[0].name).toBe('지휘부')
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

describe('npcReply', () => {
  it('answers a hit with the reported task, TODO progress and review only', () => {
    const working = member({ state: 'typing', task: { id: 'FE-1', title: '지도 화면', elapsedMin: 3 } })
    expect(npcReply(working, { strike: 'punch', askPending: false, todos: [{ done: true }, {}, {}] })).toBe('아야! 「지도 화면」 수행 중입니다 (TODO 1/3).')
    expect(npcReply(working, { strike: 'kick', askPending: false, verdict: 'PASS' })).toBe('으악! 「지도 화면」 수행 중입니다. 리뷰 승인받았습니다.')
    expect(npcReply(working, { strike: 'shoot', askPending: false, todos: [{ done: true }, {}] })).toBe('피격! 「지도 화면」 수행 중입니다 (TODO 1/2).')
  })

  it('covers waiting, away, finished and the leader waiting on an ask', () => {
    const done = { id: 'X', title: '배포' }
    expect(npcReply(member({ statusLabel: '완료 후 대기', lastCompletedTask: done }), { strike: 'punch', askPending: false })).toBe('아야! 지금은 완료 후 대기 상태입니다. 마지막으로 「배포」 완료했습니다.')
    expect(npcReply(member({ state: 'away' }), { strike: 'punch', askPending: false, verdict: 'CHANGES_REQUIRED' })).toBe('아야! 추가 보고가 없어 현재 상황은 미확인입니다. 리뷰에서 반려됐습니다.')
    expect(npcReply(member({ state: 'gone' }), { strike: 'kick', askPending: false })).toBe('으악! 이번 임무는 종료됐습니다.')
    expect(npcReply(member({ name: 'leader' }), { strike: 'punch', askPending: true })).toBe('아야! 사령관 결재 대기 중입니다.')
    expect(npcReply(member({ statusLabel: '업무 미보고' }), { strike: 'shoot', askPending: false })).toBe('피격! 지금은 업무 미보고 상태입니다.')
  })
})
