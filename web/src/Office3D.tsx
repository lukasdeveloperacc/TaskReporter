import { createPortal } from 'react-dom'
import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, OrbitControls, RoundedBox, useAnimations, useGLTF } from '@react-three/drei'
import { Box3, LoopOnce, Ray, Vector3, type Group, type Mesh, type MeshStandardMaterial, type Object3D } from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { ReportRequestResult, Review, Todo } from '../../shared/contract.ts'
import type { EmployeeView } from './office.ts'
import { ROBOT_SCALE, DESK_OFFSET_Z, DESK_HALF_X, DESK_HALF_Z, PLAYER_RADIUS, robotBounds, fitStation, overlapsRobot } from './robotPose.ts'
import { poseFlyingKick } from './flyingKick.ts'
import { DESK_FLIGHT_MS, nearestDesk, poseDeskItem, type DeskKick } from './deskKick.ts'
import { layoutZones, npcBehavior, npcReply, type DeskSpot, type Impact, type NpcBehavior, type Strike } from './office3d.ts'
import { placeLabel } from './labelPlacement.ts'
import { OfficeFloor } from './OfficeFloor.tsx'
import { Uniform3D } from './Uniform3D.tsx'
import { nearestShotHit } from './shotContact.ts'
import './office3d.css'

const MODEL_URL = '/models/robot.glb'
const LABEL_HEIGHT = 2.05
const LABEL_SCALE_DISTANCE = 11
const PLAYER_COLOR = '#f5c451'
const PLAYER_SPEED = 4.2
const REACH = 2.1
const HIT_MS = 3200
const REPORT_ORDER = '내가 물었잖아. 지금 무슨 일 하고 있어? 당장 보고해!'
const REPORT_REQUEST_FEEDBACK: Record<ReportRequestResult['status'], string> = {
  pending: '보고 요청 대기 중입니다.',
  answered: '이전 보고 요청에 답변이 있습니다.',
  ineligible: '현재 보고 요청 조건에 해당하지 않습니다.',
}
const WORK_ORDER = '전원, 지금 당장 일해!'
const AIM_MS = 90
const SHOT_INTERVAL_MS = 125
const PULSE_MS = 410
const PULSE_COUNT = Math.ceil(PULSE_MS / SHOT_INTERVAL_MS)
const PULSE_TRAVEL = 4.2
const PULSE_LEAD = 0.95
const SHOT_HIT_MS = 1100
const STRIKE_MS: Record<Strike, number> = { punch: 800, kick: 840 }
const IMPACT_MS: Record<Strike, number> = { punch: 300, kick: 390 }
const KNOCKBACK = { punch: 0.35, kick: 1.1, shoot: 0.55 }
const MOVE_KEYS: Record<string, [number, number]> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
}

type Anchors = Map<string, Object3D | Vector3>
type Hit = { strike: Impact; at: number; from: Vector3; line: string }
type PlayerStrike = { kind: Strike; at: number; landed: boolean }
type Trigger = { pressed: boolean; fired: boolean; nextAt: number }
type Pulse = { mesh: Group | null; origin: Vector3; direction: Vector3; at: number | null; distance: number; angle: number }

export type Office3DProps = {
  title: string
  members: EmployeeView[]
  verdicts: Map<string, Review['verdict']>
  todos: Map<string, Todo[]>
  askPending: boolean
  blocked: boolean
  onRequestReport: (name: string) => Promise<ReportRequestResult>
  onSelect: (name: string, trigger: HTMLElement | null) => void
  onClose: () => void
}

const displayName = (name: string) => name === 'leader' ? '지휘관 · leader' : name
const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

class WebGLBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed
      ? <p className="watch__fallback" role="alert">이 브라우저에서는 3D 지휘통제실을 열 수 없어요. 목록에서 대원을 볼 수 있어요.</p>
      : this.props.children
  }
}

/**
 * Projects label anchors to screen space each frame. Labels are plain DOM in this React tree:
 * drei's <Html> mounts a React root per label and React 19 throws when those unmount mid-commit.
 */
function LabelSync({ anchors, labels }: { anchors: Anchors; labels: Map<string, HTMLElement> }) {
  const point = useMemo(() => new Vector3(), [])
  const hud = useRef<Element[]>([])
  useEffect(() => {
    hud.current = Array.from(document.querySelectorAll('.watch__hud > *, .watch__roster, .watch__prompt'))
  }, [])
  useFrame(({ camera, size }) => {
    const projected = []
    for (const [key, element] of labels) {
      const anchor = anchors.get(key)
      if (anchor instanceof Vector3) point.copy(anchor)
      else if (anchor) { anchor.getWorldPosition(point); point.y += LABEL_HEIGHT }
      else { element.style.visibility = 'hidden'; continue }
      const distance = camera.position.distanceTo(point)
      point.project(camera)
      const speaking = element.hasAttribute('data-speaking')
      if (Math.abs(point.z) > 1 || (!speaking && (Math.abs(point.x) > 1 || Math.abs(point.y) > 1))) {
        element.style.visibility = 'hidden'
        continue
      }
      const scale = Math.min(1.15, Math.max(speaking ? 0.85 : 0.35, LABEL_SCALE_DISTANCE / distance))
      const width = element.offsetWidth * scale
      const height = element.offsetHeight * scale
      const x = (point.x + 1) / 2 * size.width - width / 2
      const y = (1 - point.y) / 2 * size.height - (element.hasAttribute('data-hang') ? 0 : height)
      const priority = speaking ? 4 : key === 'player' ? 3 : element.matches('.npc-label--near, .npc-label--selected') ? 2 : key.startsWith('npc:') ? 1 : 0
      projected.push({ element, priority, distance, x, y, width, height, scale, speaking })
    }
    projected.sort((a, b) => b.priority - a.priority || a.distance - b.distance)
    const reserved = hud.current.map((item) => item.getBoundingClientRect())
      .filter(({ width, height }) => width > 0 && height > 0)
      .map(({ left: x, top: y, width, height }) => ({ x, y, width, height }))
    for (const label of projected) {
      const placed = placeLabel(label, reserved, size, label.speaking)
      label.element.style.visibility = placed ? 'visible' : 'hidden'
      if (placed) label.element.style.transform = `translate3d(${placed.x}px, ${placed.y}px, 0) scale(${label.scale})`
    }
  })
  return null
}

/** One skinned clone per robot, painted on its "Main" material. Cloned once: useAnimations caches actions per bone set. */
function useRobot(color: string) {
  const { scene, animations } = useGLTF(MODEL_URL)
  const { model, body } = useMemo(() => {
    const copy = cloneSkinned(scene)
    let paint: MeshStandardMaterial | null = null
    copy.traverse((object) => {
      const mesh = object as Mesh
      if (!mesh.isMesh) return
      mesh.castShadow = true
      const material = mesh.material as MeshStandardMaterial
      if (material.name === 'Main') mesh.material = paint ??= material.clone()
    })
    return { model: copy, body: paint as MeshStandardMaterial | null }
  }, [scene])
  useEffect(() => () => body?.dispose(), [body])
  useEffect(() => { body?.color.set(color) }, [body, color])
  const measure = useMemo(() => robotBounds(model), [model])
  const bounds = useMemo(() => new Box3(), [])
  return { model, animations, measure, bounds }
}

function usePlay(actions: ReturnType<typeof useAnimations>['actions'], clip: string, { once = false, reduced = false, fade = 0.35, playKey = 0, poseAt }: { once?: boolean; reduced?: boolean; fade?: number; playKey?: number; poseAt?: number } = {}) {
  useEffect(() => {
    const action = actions[clip]
    if (!action) return
    action.reset().fadeIn(fade).play()
    if (poseAt !== undefined) action.time = poseAt
    action.timeScale = reduced || poseAt !== undefined ? 0 : 1
    if (once) { action.setLoop(LoopOnce, 1); action.clampWhenFinished = true }
    return () => { action.fadeOut(fade) }
  }, [actions, clip, once, reduced, fade, playKey, poseAt])
}

function Desk({ desk, color, screenOn, kicks }: { desk: DeskSpot; color: string; screenOn: boolean; kicks: Map<string, DeskKick> }) {
  const monitor = useRef<Group>(null)
  const keyboard = useRef<Group>(null)
  const cup = useRef<Group>(null)
  useFrame(() => {
    const kick = kicks.get(desk.name)
    if (!kick || !monitor.current || !keyboard.current || !cup.current) return
    const elapsed = performance.now() - kick.at
    poseDeskItem(monitor.current, elapsed, kick.angle, 1.05)
    poseDeskItem(keyboard.current, elapsed, kick.angle - 0.65, 1.28)
    poseDeskItem(cup.current, elapsed, kick.angle + 0.8, 1.5)
    if (elapsed >= DESK_FLIGHT_MS) kicks.delete(desk.name)
  })
  useEffect(() => () => { kicks.delete(desk.name) }, [kicks, desk.name])
  return <group name={`desk:${desk.name}`} position={[desk.x, 0, desk.z + DESK_OFFSET_Z]}>
    <RoundedBox args={[DESK_HALF_X * 2, 0.08, DESK_HALF_Z * 2]} radius={0.03} position={[0, 0.74, 0]} castShadow receiveShadow><meshStandardMaterial color="#526975" roughness={0.65} /></RoundedBox>
    {[-0.65, 0.65].map((x) => <mesh key={x} position={[x, 0.35, 0.02]} castShadow><boxGeometry args={[0.09, 0.7, 0.52]} /><meshStandardMaterial color="#334653" /></mesh>)}
    <group position={[0, 1.09, 0.17]}>
      <group name="desk-monitor" ref={monitor}>
        <RoundedBox args={[0.89, 0.47, 0.075]} radius={0.025} castShadow><meshStandardMaterial color="#1d2b34" /></RoundedBox>
        <mesh position={[0, 0, -0.04]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[0.81, 0.39]} /><meshStandardMaterial color={screenOn ? '#135353' : '#121c25'} />
        </mesh>
        {screenOn && [0.44, 0.31, 0.53].map((width, i) => <mesh key={width} position={[0.33 - width / 2, 0.11 - i * 0.07, -0.043]}>
          <boxGeometry args={[width, 0.018, 0.002]} /><meshBasicMaterial color="#78f3cb" />
        </mesh>)}
        <mesh position={[0.29, -0.12, 0.039]}><boxGeometry args={[0.13, 0.014, 0.005]} /><meshBasicMaterial color={screenOn ? '#78f3cb' : '#52646a'} /></mesh>
        <mesh position={[0, -0.24, 0]}><boxGeometry args={[0.075, 0.1, 0.075]} /><meshStandardMaterial color="#283b48" /></mesh>
        <mesh position={[0, -0.295, 0]}><boxGeometry args={[0.29, 0.03, 0.18]} /><meshStandardMaterial color="#283b48" /></mesh>
      </group>
    </group>
    <group position={[-0.08, 0.796, -0.19]}>
      <group name="desk-keyboard" ref={keyboard}>
        <mesh castShadow><boxGeometry args={[0.56, 0.032, 0.21]} /><meshStandardMaterial color="#233340" /></mesh>
        {[-0.055, 0, 0.055].map((z) => <mesh key={z} position={[0, 0.02, z]}><boxGeometry args={[0.46, 0.009, 0.03]} /><meshStandardMaterial color="#738894" /></mesh>)}
      </group>
    </group>
    <group position={[0.6, 0.85, -0.16]}>
      <group name="desk-cup" ref={cup}>
        <mesh castShadow><cylinderGeometry args={[0.073, 0.059, 0.14, 12]} /><meshStandardMaterial color={color} /></mesh>
        <mesh position={[0, 0.071, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.059, 12]} /><meshStandardMaterial color="#332b29" /></mesh>
      </group>
    </group>
  </group>
}

function Robot({ member, color, behavior, home, phase, hit, anchors, reduced, onSelect }: { member: EmployeeView; color: string; behavior: NpcBehavior; home: { x: number; z: number }; phase: number; hit?: Hit; anchors: Anchors; reduced: boolean; onSelect: () => void }) {
  const tint = member.state === 'gone' ? '#677374' : member.state === 'away' ? '#747760' : '#727e54'
  const { model, animations, measure, bounds } = useRobot(tint)
  const root = useRef<Group>(null)
  const { actions } = useAnimations(animations, root)
  const clip = hit ? hit.strike === 'kick' ? 'Death' : 'No' : behavior.clip
  usePlay(actions, clip, { once: clip === 'Sitting' || clip === 'Death' || clip === 'No', reduced, fade: hit ? 0.12 : 0.35, playKey: hit?.at })
  useEffect(() => {
    const key = `npc:${member.name}`
    if (root.current) anchors.set(key, root.current)
    return () => { anchors.delete(key) }
  }, [anchors, member.name])
  const away = useMemo(() => new Vector3(), [])
  useFrame(({ clock }) => {
    const group = root.current
    if (!group) return
    group.position.set(home.x, 0, home.z)
    group.rotation.y = 0
    if (behavior.wander && !hit) {
      const t = clock.elapsedTime * 0.45 + phase
      group.position.x += Math.cos(t) * 0.7
      group.position.z += Math.sin(t) * 0.45 - 0.35
      group.rotation.y = -t
    } else if (hit) {
      group.rotation.y = Math.atan2(hit.from.x - home.x, hit.from.z - home.z)
      if (!reduced) {
        const t = (performance.now() - hit.at) / 1000
        const recovery = hit.strike === 'shoot' ? 0.6 : 1.6
        const push = t < 0.18 ? t / 0.18 : Math.max(0, 1 - (t - 0.18) / recovery)
        away.set(home.x - hit.from.x, 0, home.z - hit.from.z).normalize().multiplyScalar(KNOCKBACK[hit.strike] * push)
        group.position.add(away)
      }
    }
    const lift = measure(bounds)
    const player = anchors.get('player')
    const shift = fitStation(bounds, home, player instanceof Vector3 ? player : player?.position)
    away.set(shift.x, lift, shift.z)
    group.position.add(away)
    group.userData.footprint = bounds.translate(away)
  })
  return <group ref={root} position={[home.x, 0, home.z]} onClick={(event) => { event.stopPropagation(); onSelect() }}
    onPointerOver={(event) => { event.stopPropagation(); document.body.style.cursor = 'pointer' }} onPointerOut={() => { document.body.style.cursor = '' }}>
    <primitive object={model} scale={ROBOT_SCALE} />
    <Uniform3D model={model} rank={member.name === 'leader' ? 'officer' : 'trooper'} insignia={color} />
  </group>
}

type PlayerProps = {
  start: Vector3
  desks: DeskSpot[]
  room: { halfX: number; halfZ: number }
  enabled: () => boolean
  anchors: Anchors
  reduced: boolean
  onMove: (position: Vector3) => void
  onNear: (name: string | null) => void
  onInteract: (name: string) => void
  onStrike: (name: string | null, strike: Strike, from: Vector3) => void
  onShoot: (position: Vector3, at: number) => void
  onShotHit: (name: string, from: Vector3) => void
}

function Player(props: PlayerProps) {
  const latest = useRef(props)
  latest.current = props
  const { start, desks, room, anchors, reduced } = props
  const { model, animations, measure, bounds } = useRobot('#67744c')
  const root = useRef<Group>(null)
  const { actions } = useAnimations(animations, root)
  const grounded = useRef<Group>(null)
  const kickBody = useRef<Group>(null)
  const blaster = useRef<Group>(null)
  const palm = useMemo(() => model.getObjectByName('Palm1R'), [model])
  const pulses = useMemo(() => Array.from({ length: PULSE_COUNT }, (): Pulse => ({
    mesh: null, origin: new Vector3(), direction: new Vector3(), at: null, distance: 0, angle: 0,
  })), [])
  const ray = useMemo(() => new Ray(), [])
  const camera = useThree((state) => state.camera)
  const held = useRef(new Set<string>())
  const active = useRef<PlayerStrike | null>(null)
  const trigger = useRef<Trigger | null>(null)
  const near = useRef<string | null>(null)
  const [clip, setClip] = useState<'Idle' | 'Running' | 'Punch' | 'WalkJump' | 'Aim'>('Idle')
  const clipRef = useRef(clip)
  usePlay(actions, clip === 'Aim' ? 'Punch' : clip, {
    once: clip === 'Punch' || clip === 'WalkJump', reduced, fade: 0.1, poseAt: clip === 'Aim' ? 0.27 : undefined,
  })

  const clear = () => {
    held.current.clear()
    active.current = null
    trigger.current = null
    for (const pulse of pulses) pulse.at = null
  }
  const vectors = useMemo(() => ({ forward: new Vector3(), right: new Vector3(), step: new Vector3(), up: new Vector3(0, 1, 0) }), [])

  useEffect(() => {
    if (root.current) anchors.set('player', root.current)
    return () => { anchors.delete('player') }
  }, [anchors])

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey || !latest.current.enabled()) return
      if (MOVE_KEYS[event.code]) { event.preventDefault(); held.current.add(event.code); return }
      if (event.repeat) return
      if (event.code === 'Enter' && near.current) { event.preventDefault(); latest.current.onInteract(near.current) }
      const group = root.current
      if (!group || active.current || trigger.current?.pressed) return
      if (event.code === 'KeyE') {
        event.preventDefault()
        const at = performance.now()
        trigger.current = { pressed: true, fired: false, nextAt: at + AIM_MS }
        latest.current.onShoot(group.position, at)
      }
      if (!trigger.current && (event.code === 'KeyQ' || event.code === 'KeyW')) {
        event.preventDefault()
        const kind = event.code === 'KeyQ' ? 'punch' : 'kick'
        const npc = near.current ? anchors.get(`npc:${near.current}`) : undefined
        const target = npc && !(npc instanceof Vector3) ? npc.position : kind === 'kick' ? nearestDesk(latest.current.desks, group.position) : undefined
        if (target) group.rotation.y = Math.atan2(target.x - group.position.x, target.z - group.position.z)
        actions[kind === 'punch' ? 'Punch' : 'WalkJump']?.reset()
        active.current = { kind, at: performance.now(), landed: false }
      }
    }
    const up = (event: KeyboardEvent) => {
      held.current.delete(event.code)
      if (event.code === 'KeyE' && trigger.current) {
        if (trigger.current.fired) trigger.current = null
        else trigger.current.pressed = false
      }
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', clear) }
  }, [actions, anchors, pulses])

  useFrame((_, delta) => {
    const group = root.current
    if (!group) return
    const now = performance.now()
    if (!latest.current.enabled()) clear()
    const action = active.current
    const firing = trigger.current
    let x = 0
    let z = 0
    for (const code of held.current) { x += MOVE_KEYS[code][0]; z += MOVE_KEYS[code][1] }
    const moving = !action && !firing && (x !== 0 || z !== 0)
    if (moving) {
      const { forward, right, step, up } = vectors
      camera.getWorldDirection(forward).setY(0).normalize()
      right.crossVectors(forward, up)
      step.copy(right).multiplyScalar(x).addScaledVector(forward, -z).normalize()
      group.rotation.y = Math.atan2(step.x, step.z)
      step.multiplyScalar(PLAYER_SPEED * Math.min(delta, 0.05))
      const blocked = (px: number, pz: number) => {
        if (Math.abs(px) > room.halfX || Math.abs(pz) > room.halfZ || desks.some((desk) =>
          Math.abs(px - desk.x) < DESK_HALF_X + PLAYER_RADIUS && Math.abs(pz - desk.z) < DESK_HALF_Z + PLAYER_RADIUS)) return true
        for (const [key, anchor] of anchors) {
          if (key.startsWith('npc:') && !(anchor instanceof Vector3) && anchor.userData.footprint
            && overlapsRobot(px, pz, anchor.userData.footprint)) return true
        }
        return false
      }
      // Axis-separated so the player slides along desks instead of sticking.
      if (!blocked(group.position.x + step.x, group.position.z)) group.position.x += step.x
      if (!blocked(group.position.x, group.position.z + step.z)) group.position.z += step.z
      latest.current.onMove(group.position)
    }
    const nextClip = firing && !reduced ? 'Aim' : action?.kind === 'kick' && !reduced ? 'WalkJump'
      : action?.kind === 'punch' ? 'Punch' : moving ? 'Running' : 'Idle'
    if (nextClip !== clipRef.current) { clipRef.current = nextClip; setClip(nextClip) }

    let closest: string | null = null
    let best = REACH
    for (const [key, anchor] of anchors) {
      if (!key.startsWith('npc:') || anchor instanceof Vector3) continue
      const distance = Math.hypot(anchor.position.x - group.position.x, anchor.position.z - group.position.z)
      if (distance < best) { best = distance; closest = key.slice(4) }
    }
    if (closest !== near.current) { near.current = closest; latest.current.onNear(closest) }

    const kickPhase = action?.kind === 'kick' && !reduced ? (now - action.at) / STRIKE_MS.kick : 0
    if (kickBody.current) poseFlyingKick(kickBody.current, kickPhase)
    if (grounded.current) {
      grounded.current.position.y = 0
      grounded.current.position.y = measure(bounds)
    }
    if (blaster.current) {
      blaster.current.visible = Boolean(firing)
      if (firing && palm) {
        palm.getWorldPosition(blaster.current.position)
        group.worldToLocal(blaster.current.position)
        blaster.current.position.z += 0.12
      }
    }
    if (firing && blaster.current && now >= firing.nextAt) {
      const pulse = pulses.find(({ at }) => at === null)
      if (pulse) {
        pulse.origin.copy(blaster.current.position)
        pulse.origin.y += 0.04
        pulse.origin.z += 0.25
        group.localToWorld(pulse.origin)
        pulse.direction.set(0, 0, 1).transformDirection(group.matrixWorld)
        pulse.angle = group.rotation.y
        pulse.at = now
        pulse.distance = 0
        firing.fired = true
        firing.nextAt = now + SHOT_INTERVAL_MS
        if (!firing.pressed) trigger.current = null
      }
    }
    for (const pulse of pulses) {
      const mesh = pulse.mesh
      if (!mesh) continue
      mesh.visible = false
      if (pulse.at === null) continue
      const travel = Math.min(1, (now - pulse.at) / PULSE_MS)
      const distance = PULSE_LEAD + (reduced ? 1 : travel) * PULSE_TRAVEL
      if (distance > pulse.distance) {
        ray.origin.copy(pulse.origin).addScaledVector(pulse.direction, pulse.distance)
        ray.direction.copy(pulse.direction)
        const target = nearestShotHit(anchors, ray, distance - pulse.distance)
        if (target) {
          pulse.at = null
          latest.current.onShotHit(target, pulse.origin.clone())
          continue
        }
        pulse.distance = distance
      }
      if (travel >= 1) {
        pulse.at = null
        continue
      }
      mesh.position.copy(pulse.origin).addScaledVector(pulse.direction, reduced ? PULSE_LEAD : distance - 0.48)
      mesh.rotation.y = pulse.angle
      mesh.visible = true
    }
    if (!action) return
    const elapsed = now - action.at
    if (!action.landed && elapsed >= IMPACT_MS[action.kind]) {
      action.landed = true
      latest.current.onStrike(near.current, action.kind, group.position.clone())
    }
    if (elapsed >= STRIKE_MS[action.kind]) active.current = null
  })

  return <>
    <group ref={root} position={start.toArray()}>
      <group ref={grounded}><group ref={kickBody}><primitive object={model} scale={ROBOT_SCALE} /></group></group>
      <Uniform3D model={model} rank="commander" insignia={PLAYER_COLOR} />
      <group ref={blaster} visible={false} position={[-0.31, 0.74, 0.64]}>
        <mesh><boxGeometry args={[0.19, 0.18, 0.44]} /><meshStandardMaterial color="#314453" metalness={0.35} /></mesh>
        <mesh position={[0, 0.04, 0.21]}><boxGeometry args={[0.14, 0.09, 0.08]} /><meshBasicMaterial color="#75fff2" toneMapped={false} /></mesh>
      </group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}><ringGeometry args={[0.4, 0.5, 40]} /><meshBasicMaterial color={PLAYER_COLOR} transparent opacity={0.7} /></mesh>
    </group>
    {pulses.map((pulse, index) =>
      <group key={index} ref={(mesh) => { pulse.mesh = mesh }} name="energy-bolt" visible={false}>
        <mesh><boxGeometry args={[0.18, 0.18, 0.95]} /><meshBasicMaterial color="#42f4dd" transparent opacity={0.45} depthWrite={false} toneMapped={false} /></mesh>
        <mesh position={[0, 0, 0.12]}><boxGeometry args={[0.07, 0.07, 0.75]} /><meshBasicMaterial color="#e3fffb" toneMapped={false} /></mesh>
      </group>)}
  </>
}

/** Keeps the orbit target on a moving point (player or selected member) without fighting the user's own orbit and zoom. */
function CameraRig({ focus, zoomKey, zoomTo, reduced }: { focus: RefObject<Vector3 | null>; zoomKey: number; zoomTo: number; reduced: boolean }) {
  const controls = useThree((state) => state.controls) as unknown as { target: Vector3 } | null
  const camera = useThree((state) => state.camera)
  const zoom = useRef<number | null>(null)
  const scratch = useMemo(() => ({ step: new Vector3(), offset: new Vector3() }), [])
  useEffect(() => { if (zoomKey) zoom.current = zoomTo }, [zoomKey, zoomTo])
  useFrame(() => {
    const point = focus.current
    if (!point || !controls) return
    const alpha = reduced ? 1 : 0.12
    const { step, offset } = scratch
    step.set(point.x, 1, point.z).sub(controls.target).multiplyScalar(alpha)
    controls.target.add(step)
    camera.position.add(step)
    if (zoom.current === null) return
    offset.copy(camera.position).sub(controls.target)
    const length = offset.length()
    if (length <= zoom.current + 0.05) { zoom.current = null; return }
    offset.setLength(length + (zoom.current - length) * (reduced ? 1 : 0.08))
    camera.position.copy(controls.target).add(offset)
  })
  return null
}

export default function Office3D({ title, members, verdicts, todos, askPending, blocked, onRequestReport, onSelect, onClose }: Office3DProps) {
  const reduced = useMemo(prefersReducedMotion, [])
  const zones = useMemo(() => layoutZones(members), [members])
  const [selected, setSelected] = useState<string | null>(null)
  const [near, setNear] = useState<string | null>(null)
  const kicks = useMemo(() => new Map<string, DeskKick>(), [])
  const [hits, setHits] = useState<Record<string, Hit>>({})
  const [workOrderAt, setWorkOrderAt] = useState<number | null>(null)
  const order = workOrderAt !== null ? WORK_ORDER : Object.keys(hits).length ? REPORT_ORDER : null
  const [speech, setSpeech] = useState({ text: '' })
  const [following, setFollowing] = useState(false)
  const [zoom, setZoom] = useState({ key: 0, to: 6 })
  const focus = useRef<Vector3 | null>(null)
  const timers = useRef(new Set<number>())
  const listRef = useRef<HTMLUListElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const blockedRef = useRef(blocked)
  blockedRef.current = blocked
  const halfX = Math.max(4.5, ...zones.map((zone) => Math.abs(zone.x) + zone.width / 2))
  const halfZ = Math.max(4.5, ...zones.map((zone) => Math.abs(zone.z) + zone.depth / 2))
  const extent = Math.hypot(halfX, halfZ)
  // Narrow (portrait) screens need the camera further back to fit the same floor width.
  const fit = useMemo(() => Math.min(2.2, Math.max(1, 1.4 / (window.innerWidth / window.innerHeight))), [])
  const anchors = useMemo<Anchors>(() => new Map(), [])
  const labels = useMemo(() => new Map<string, HTMLElement>(), [])
  for (const zone of zones) anchors.set(`zone:${zone.key}`, new Vector3(zone.x, 0.1, zone.z + zone.depth / 2))
  const labelRef = (key: string) => (element: HTMLElement | null) => { if (element) labels.set(key, element); else labels.delete(key) }
  const behaviors = new Map(members.map((member) => [member.name, npcBehavior(member, { verdict: verdicts.get(member.name), askPending, reducedMotion: reduced })]))
  const desks = useMemo(() => zones.flatMap((zone) => zone.desks.map((desk) => ({ ...desk, z: desk.z + DESK_OFFSET_Z }))), [zones])
  const start = useMemo(() => {
    const front = desks.reduce<(typeof desks)[number] | undefined>((nearest, desk) =>
      !nearest || desk.z > nearest.z || (desk.z === nearest.z && Math.abs(desk.x) < Math.abs(nearest.x)) ? desk : nearest, undefined)
    return front ? new Vector3(front.x + DESK_HALF_X + PLAYER_RADIUS + 0.2, 0, front.z - 0.4) : new Vector3()
  }, [desks])

  useEffect(() => { stageRef.current?.focus() }, [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !blocked) { event.preventDefault(); onClose() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [blocked, onClose])
  useEffect(() => () => { document.body.style.cursor = '' }, [])
  useEffect(() => {
    // Modal: keep Tab and screen readers out of the page behind the overlay.
    const page = document.getElementById('root')
    if (!page) return
    page.inert = true
    return () => { page.inert = false }
  }, [])
  useEffect(() => () => { for (const timer of timers.current) clearTimeout(timer) }, [])
  useEffect(() => {
    if (workOrderAt === null) return
    const timer = window.setTimeout(() => setWorkOrderAt(null), HIT_MS)
    return () => clearTimeout(timer)
  }, [workOrderAt])

  const flyTo = (point: Vector3, distance: number) => {
    focus.current = point
    setFollowing(true)
    setZoom((value) => ({ key: value.key + 1, to: distance }))
  }
  const select = (name: string, { fly = true } = {}) => {
    setSelected(name)
    const robot = anchors.get(`npc:${name}`)
    if (fly && robot && !(robot instanceof Vector3)) flyTo(robot.position, 5.5)
    // Return keyboard interaction to the stage when Enter opened the dialog.
    onSelect(name, fly ? listRef.current?.querySelector<HTMLElement>(`[data-member="${CSS.escape(name)}"]`) ?? null : stageRef.current)
  }
  const showHit = (name: string, hit: Hit, duration: number) => {
    setHits((value) => ({ ...value, [name]: hit }))
    const timer = window.setTimeout(() => {
      timers.current.delete(timer)
      setHits((value) => { if (value[name]?.at !== hit.at) return value; const next = { ...value }; delete next[name]; return next })
    }, duration)
    timers.current.add(timer)
  }
  const reactToImpact = (name: string | null, kind: Impact, from: Vector3) => {
    if (kind === 'kick') {
      const desk = name ? desks.find((item) => item.name === name) : nearestDesk(desks, from)
      if (desk) {
        if (!reduced) kicks.set(desk.name, { at: performance.now(), angle: Math.atan2(desk.x - from.x, desk.z - from.z) })
        if (!name) setSpeech({ text: `${displayName(desk.name)}의 책상 위 장비를 찼습니다.` })
      }
    }
    if (!name || (kind === 'shoot' && hits[name]?.strike === 'shoot')) return
    const member = members.find((candidate) => candidate.name === name)
    if (!member) return
    const line = npcReply(member, { strike: kind, verdict: verdicts.get(name), askPending, todos: todos.get(name) })
    const at = performance.now()
    if (kind !== 'shoot') setWorkOrderAt(null)
    showHit(name, { strike: kind, at, from, line }, kind === 'shoot' ? SHOT_HIT_MS : HIT_MS)
    const reply = `${displayName(name)}: ${line}`
    const announcement = { text: kind === 'shoot' ? reply : `사령관: ${REPORT_ORDER} ${reply}` }
    setSpeech(announcement)
    if (kind !== 'kick' || member.statusLabel !== '업무 미보고') return
    const showRequestFeedback = (feedback: string) => {
      setHits((value) => {
        const hit = value[name]
        return hit?.at === at ? { ...value, [name]: { ...hit, line: `${line} ${feedback}` } } : value
      })
      setSpeech((value) => value === announcement ? { text: `${announcement.text} ${feedback}` } : value)
    }
    void onRequestReport(name).then(
      ({ status }) => showRequestFeedback(REPORT_REQUEST_FEEDBACK[status]),
      () => showRequestFeedback('보고 요청을 등록하지 못했습니다.'),
    )
  }
  const gameKeysEnabled = () => !blockedRef.current && (document.activeElement === stageRef.current || document.activeElement === document.body)

  // Portal: page sections use transforms/backdrop filters that would trap a fixed overlay.
  return createPortal(<div className="watch" role="dialog" aria-modal="true" aria-label={`${title} 지휘통제실`}>
    <div ref={stageRef} className="watch__canvas" tabIndex={0} role="application"
      aria-label="사이버 부대 지휘통제실. 방향키로 이동하고, 대원 옆에서 Enter로 업무를 봐요. Q는 펀치, W는 날아차기, E를 누르고 있으면 연사해요.">
      <WebGLBoundary>
        <Canvas shadows dpr={[1, 2]} camera={{ position: [extent * 0.35 * fit, extent * 1.05 * fit, extent * 1.45 * fit], fov: 38 }} onPointerMissed={() => setSelected(null)}>
          <color attach="background" args={['#101c22']} />
          <fog attach="fog" args={['#101c22', extent * 2.4 * fit, extent * 4.5 * fit]} />
          <ambientLight intensity={0.45} />
          <hemisphereLight args={['#dfe5ff', '#3a4466', 1.5]} />
          <directionalLight position={[extent * 0.6, extent * 1.4, extent * 0.9]} intensity={2.6} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-extent * 1.2} shadow-camera-right={extent * 1.2} shadow-camera-top={extent * 1.2} shadow-camera-bottom={-extent * 1.2} />
          <OfficeFloor zones={zones} halfX={halfX} halfZ={halfZ} />
          <Suspense fallback={null}>
            {zones.map((zone) => <group key={zone.key}>
              {zone.desks.map((desk) => {
                const member = members.find(({ name }) => name === desk.name)!
                const behavior = behaviors.get(member.name)!
                return <group key={desk.name}>
                  <Desk desk={desk} color={zone.color} screenOn={behavior.screenOn} kicks={kicks} />
                  <Robot member={member} color={zone.color} behavior={behavior} home={desk} phase={desk.x + desk.z} hit={hits[member.name]} anchors={anchors} reduced={reduced} onSelect={() => select(member.name)} />
                </group>
              })}
            </group>)}
            <Player start={start} desks={desks} room={{ halfX, halfZ }} enabled={gameKeysEnabled} anchors={anchors} reduced={reduced}
              onMove={(position) => { if (focus.current !== position) flyTo(position, 7) }}
              onNear={setNear} onInteract={(name) => select(name, { fly: false })} onStrike={reactToImpact}
              onShotHit={(name, from) => reactToImpact(name, 'shoot', from)}
              onShoot={(position, at) => {
                if (focus.current !== position) flyTo(position, 7)
                setWorkOrderAt(at)
                setSpeech({ text: `사령관: ${WORK_ORDER} 전방으로 에너지탄을 발사합니다.` })
              }} />
            <ContactShadows position={[0, 0.02, 0]} scale={extent * 3} opacity={0.4} blur={2.4} far={4} />
          </Suspense>
          <OrbitControls makeDefault enableDamping={!reduced} maxPolarAngle={Math.PI * 0.44} minDistance={3.5} maxDistance={extent * 2.6 * fit} autoRotate={!reduced && !following} autoRotateSpeed={0.35} />
          <CameraRig focus={focus} zoomKey={zoom.key} zoomTo={zoom.to} reduced={reduced} />
          <LabelSync anchors={anchors} labels={labels} />
        </Canvas>
      </WebGLBoundary>
    </div>
    <div className="watch__labels" aria-hidden="true">
      {zones.map((zone) => <span key={zone.key} ref={labelRef(`zone:${zone.key}`)} data-hang="" className="zone-label" style={{ borderColor: zone.color }}>{zone.name}</span>)}
      <span ref={labelRef('player')} data-speaking={Boolean(order) || undefined} className="npc-label npc-label--player">
        {order && <span className="npc-label__say npc-label__say--order">{order}</span>}
        <span className="npc-label__name">사령관 · 나</span>
      </span>
      {members.map((member) => {
        const hit = hits[member.name]
        return <button key={member.name} ref={labelRef(`npc:${member.name}`)} type="button" data-speaking={hit ? true : undefined} tabIndex={-1} onMouseDown={(event) => event.preventDefault()}
          className={`npc-label npc-label--${member.state}${selected === member.name ? ' npc-label--selected' : ''}${near === member.name ? ' npc-label--near' : ''}`} onClick={() => select(member.name)}>
          {hit && <span className={`npc-label__say npc-label__say--${hit.strike}`}>{hit.line}</span>}
          <span className="npc-label__emote">{behaviors.get(member.name)!.emote}</span>
          <span className="npc-label__name">{displayName(member.name)}</span>
          <span className="npc-label__status">{member.statusLabel}</span>
        </button>
      })}
    </div>
    <header className="watch__hud">
      <div>
        <p className="eyebrow">사이버 부대 지휘통제실</p>
        <h2>{title}</h2>
        <p className="watch__help">방향키로만 이동 · Q 펀치 · W 날아차기 · E 길게 눌러 연사 · 드래그 회전 · 스크롤 확대</p>
      </div>
      <button type="button" className="watch__close" onClick={onClose}>닫기</button>
    </header>
    <div className="watch__prompt">
      {near
        ? <p><strong>{displayName(near)}</strong> 옆이에요 · <kbd>Enter</kbd> 업무 보기 · <kbd>Q</kbd> 펀치 · <kbd>W</kbd> 날아차기</p>
        : <p>방향키로 대원에게 다가가 보세요</p>}
    </div>
    <p className="visually-hidden" aria-live="polite">{speech.text}</p>
    <nav className="watch__roster" aria-label="대원 명단">
      <div className="watch__roster-head"><strong>근무 현황</strong><span>작업 중 {members.filter((member) => member.state === 'typing').length} / {members.length}명</span></div>
      <ul ref={listRef}>
        {members.map((member) => <li key={member.name}>
          <button type="button" data-member={member.name} aria-pressed={selected === member.name} className={`roster-item roster-item--${member.state}`} onClick={() => select(member.name)}>
            <strong>{displayName(member.name)}</strong><span>{member.statusLabel}{member.state === 'typing' && member.task ? ` · ${member.task.title || member.task.id}` : ''}</span>
          </button>
        </li>)}
      </ul>
    </nav>
  </div>, document.body)
}

useGLTF.preload(MODEL_URL)
