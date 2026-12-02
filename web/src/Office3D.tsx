import { createPortal } from 'react-dom'
import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, OrbitControls, RoundedBox, useAnimations, useGLTF } from '@react-three/drei'
import { LoopOnce, Vector3, type Group, type Mesh, type MeshStandardMaterial, type Object3D } from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { Review, Todo } from '../../shared/contract.ts'
import type { EmployeeView } from './office.ts'
import { layoutZones, npcBehavior, npcReply, type NpcBehavior, type Strike } from './office3d.ts'
import './office3d.css'

const MODEL_URL = '/models/robot.glb'
const ROBOT_SCALE = 0.32
const LABEL_HEIGHT = 2.05
const LABEL_SCALE_DISTANCE = 11
const PLAYER_COLOR = '#f5c451'
const PLAYER_SPEED = 4.2
const PLAYER_RADIUS = 0.35
const REACH = 2.1
const HIT_MS = 2800
const STRIKE_MS: Record<Strike, number> = { punch: 800, kick: 560 }
const IMPACT_MS: Record<Strike, number> = { punch: 300, kick: 220 }
const KNOCKBACK: Record<Strike, number> = { punch: 0.35, kick: 1.1 }
const DESK_HALF = { x: 0.75 + PLAYER_RADIUS, z: 0.38 + PLAYER_RADIUS }
const MOVE_KEYS: Record<string, [number, number]> = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
}

type Anchors = Map<string, Object3D | Vector3>
type Hit = { strike: Strike; at: number; from: Vector3; line: string }

export type Office3DProps = {
  title: string
  members: EmployeeView[]
  verdicts: Map<string, Review['verdict']>
  todos: Map<string, Todo[]>
  askPending: boolean
  blocked: boolean
  onSelect: (name: string, trigger: HTMLElement | null) => void
  onClose: () => void
}

const displayName = (name: string) => name === 'leader' ? '부장 · leader' : name
const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

class WebGLBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed
      ? <p className="watch__fallback" role="alert">이 브라우저에서는 3D 사무실을 열 수 없어요. 오른쪽 목록에서 파티원을 볼 수 있어요.</p>
      : this.props.children
  }
}

/**
 * Projects label anchors to screen space each frame. Labels are plain DOM in this React tree:
 * drei's <Html> mounts a React root per label and React 19 throws when those unmount mid-commit.
 */
function LabelSync({ anchors, labels }: { anchors: Anchors; labels: Map<string, HTMLElement> }) {
  const point = useMemo(() => new Vector3(), [])
  useFrame(({ camera, size }) => {
    for (const [key, element] of labels) {
      const anchor = anchors.get(key)
      if (!anchor) continue
      if (anchor instanceof Vector3) point.copy(anchor)
      else anchor.getWorldPosition(point).setY(LABEL_HEIGHT)
      const distance = camera.position.distanceTo(point)
      point.project(camera)
      if (point.z > 1) { element.style.visibility = 'hidden'; continue }
      const scale = Math.min(1.15, Math.max(0.35, LABEL_SCALE_DISTANCE / distance))
      element.style.visibility = 'visible'
      element.style.zIndex = String(Math.round((1 - point.z) * 5000))
      // Member labels float above the anchor; zone labels hang below the zone's front edge.
      const lift = element.dataset.hang ? '0' : '-100%'
      element.style.transform = `translate3d(${(point.x + 1) / 2 * size.width}px, ${(1 - point.y) / 2 * size.height}px, 0) scale(${scale}) translate(-50%, ${lift})`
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
  return { model, animations }
}

function usePlay(actions: ReturnType<typeof useAnimations>['actions'], clip: string, { once = false, reduced = false, fade = 0.35 } = {}) {
  useEffect(() => {
    const action = actions[clip]
    if (!action) return
    action.reset().fadeIn(fade).play()
    action.timeScale = reduced ? 0 : 1
    if (once) { action.setLoop(LoopOnce, 1); action.clampWhenFinished = true }
    return () => { action.fadeOut(fade) }
  }, [actions, clip, once, reduced, fade])
}

function Desk({ x, z, color, screenOn }: { x: number; z: number; color: string; screenOn: boolean }) {
  return <group position={[x, 0, z + 0.75]}>
    <RoundedBox args={[1.5, 0.08, 0.75]} radius={0.03} position={[0, 0.74, 0]} castShadow receiveShadow><meshStandardMaterial color="#5a679a" roughness={0.55} /></RoundedBox>
    {[[-0.68, -0.3], [0.68, -0.3], [-0.68, 0.3], [0.68, 0.3]].map(([lx, lz]) => <mesh key={`${lx}${lz}`} position={[lx, 0.36, lz]} castShadow><boxGeometry args={[0.06, 0.72, 0.06]} /><meshStandardMaterial color="#3a4468" /></mesh>)}
    <group position={[0, 1.08, 0.12]}>
      <RoundedBox args={[0.78, 0.48, 0.05]} radius={0.02} castShadow><meshStandardMaterial color="#2a3150" /></RoundedBox>
      <mesh position={[0, 0, -0.03]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.7, 0.4]} />
        <meshStandardMaterial color={screenOn ? '#7be6bd' : '#1b2138'} emissive={screenOn ? '#3fcf9b' : '#000000'} emissiveIntensity={screenOn ? 1.6 : 0} />
      </mesh>
      <mesh position={[0, -0.3, 0]}><boxGeometry args={[0.08, 0.14, 0.08]} /><meshStandardMaterial color="#3a4468" /></mesh>
    </group>
    <mesh position={[0.62, 0.79, -0.22]} castShadow><cylinderGeometry args={[0.07, 0.06, 0.1, 12]} /><meshStandardMaterial color={color} /></mesh>
  </group>
}

function Robot({ member, color, behavior, home, phase, hit, anchors, reduced, onSelect }: { member: EmployeeView; color: string; behavior: NpcBehavior; home: { x: number; z: number }; phase: number; hit?: Hit; anchors: Anchors; reduced: boolean; onSelect: () => void }) {
  const tint = member.state === 'gone' ? '#8a93a6' : member.state === 'away' ? '#a49be0' : color
  const { model, animations } = useRobot(tint)
  const root = useRef<Group>(null)
  const { actions } = useAnimations(animations, root)
  const clip = hit ? hit.strike === 'kick' ? 'Death' : 'No' : behavior.clip
  usePlay(actions, clip, { once: clip === 'Sitting' || clip === 'Death' || clip === 'No', reduced, fade: hit ? 0.12 : 0.35 })
  useEffect(() => {
    const key = `npc:${member.name}`
    if (root.current) anchors.set(key, root.current)
    return () => { anchors.delete(key) }
  }, [anchors, member.name])
  const away = useMemo(() => new Vector3(), [])
  useFrame(({ clock }) => {
    const group = root.current
    if (!group) return
    if (behavior.wander && !hit) {
      // Waiting members stroll a small loop beside their desk.
      const t = clock.elapsedTime * 0.45 + phase
      group.position.set(home.x + Math.cos(t) * 0.7, 0, home.z - 0.2 + Math.sin(t) * 0.45)
      group.rotation.y = -t
      return
    }
    group.position.set(home.x, 0, home.z)
    group.rotation.y = 0
    if (!hit) return
    // Face the player and get knocked back, then drift home.
    group.rotation.y = Math.atan2(hit.from.x - home.x, hit.from.z - home.z)
    if (reduced) return
    const t = (performance.now() - hit.at) / 1000
    const push = t < 0.18 ? t / 0.18 : Math.max(0, 1 - (t - 0.18) / 1.6)
    away.set(home.x - hit.from.x, 0, home.z - hit.from.z).normalize().multiplyScalar(KNOCKBACK[hit.strike] * push)
    group.position.add(away)
  })
  return <group ref={root} position={[home.x, 0, home.z]} onClick={(event) => { event.stopPropagation(); onSelect() }}
    onPointerOver={(event) => { event.stopPropagation(); document.body.style.cursor = 'pointer' }} onPointerOut={() => { document.body.style.cursor = '' }}>
    <primitive object={model} scale={ROBOT_SCALE} />
  </group>
}

type PlayerProps = {
  start: Vector3
  desks: { x: number; z: number }[]
  bound: number
  enabled: () => boolean
  anchors: Anchors
  reduced: boolean
  onMove: (position: Vector3) => void
  onNear: (name: string | null) => void
  onInteract: (name: string) => void
  onStrike: (name: string, strike: Strike, from: Vector3) => void
}

/** The player's own robot: WASD/arrow keys walk relative to the camera, Enter opens the nearby member, J punches, K kicks. */
function Player(props: PlayerProps) {
  const latest = useRef(props)
  latest.current = props
  const { start, desks, bound, anchors, reduced } = props
  const { model, animations } = useRobot(PLAYER_COLOR)
  const root = useRef<Group>(null)
  const { actions } = useAnimations(animations, root)
  const leg = useMemo(() => model.getObjectByName('UpperLegR'), [model])
  const camera = useThree((state) => state.camera)
  const held = useRef(new Set<string>())
  const strike = useRef<{ kind: Strike; at: number; landed: boolean } | null>(null)
  const near = useRef<string | null>(null)
  const [clip, setClip] = useState<'Idle' | 'Running' | 'Punch'>('Idle')
  const clipRef = useRef(clip)
  usePlay(actions, clip, { once: clip === 'Punch', reduced, fade: 0.15 })
  const vectors = useMemo(() => ({ forward: new Vector3(), right: new Vector3(), step: new Vector3(), up: new Vector3(0, 1, 0), spot: new Vector3() }), [])

  useEffect(() => {
    if (root.current) anchors.set('player', root.current)
    return () => { anchors.delete('player') }
  }, [anchors])

  useEffect(() => {
    const faceNear = () => {
      const target = near.current && anchors.get(`npc:${near.current}`)
      const group = root.current
      if (!target || !group || target instanceof Vector3) return
      group.rotation.y = Math.atan2(target.position.x - group.position.x, target.position.z - group.position.z)
    }
    const down = (event: KeyboardEvent) => {
      if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey || !latest.current.enabled()) return
      if (MOVE_KEYS[event.code]) { event.preventDefault(); held.current.add(event.code); return }
      if (event.repeat) return
      if (event.code === 'Enter' && near.current) { event.preventDefault(); latest.current.onInteract(near.current) }
      if ((event.code === 'KeyJ' || event.code === 'KeyK') && !strike.current) {
        event.preventDefault()
        faceNear()
        strike.current = { kind: event.code === 'KeyJ' ? 'punch' : 'kick', at: performance.now(), landed: false }
      }
    }
    const up = (event: KeyboardEvent) => { held.current.delete(event.code) }
    const clear = () => held.current.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', clear) }
  }, [anchors])

  useFrame((_, delta) => {
    const group = root.current
    if (!group) return
    const now = performance.now()
    const action = strike.current
    let x = 0
    let z = 0
    if (latest.current.enabled()) for (const code of held.current) { x += MOVE_KEYS[code][0]; z += MOVE_KEYS[code][1] }
    else held.current.clear()
    const moving = !action && (x !== 0 || z !== 0)
    if (moving) {
      const { forward, right, step, up } = vectors
      camera.getWorldDirection(forward).setY(0).normalize()
      right.crossVectors(forward, up)
      step.copy(right).multiplyScalar(x).addScaledVector(forward, -z).normalize()
      group.rotation.y = Math.atan2(step.x, step.z)
      step.multiplyScalar(PLAYER_SPEED * Math.min(delta, 0.05))
      const blocked = (px: number, pz: number) => Math.hypot(px, pz) > bound
        || desks.some((desk) => Math.abs(px - desk.x) < DESK_HALF.x && Math.abs(pz - desk.z) < DESK_HALF.z)
      // Axis-separated so the player slides along desks instead of sticking.
      if (!blocked(group.position.x + step.x, group.position.z)) group.position.x += step.x
      if (!blocked(group.position.x, group.position.z + step.z)) group.position.z += step.z
      latest.current.onMove(group.position)
    }
    const nextClip = action?.kind === 'punch' ? 'Punch' : moving ? 'Running' : 'Idle'
    if (nextClip !== clipRef.current) { clipRef.current = nextClip; setClip(nextClip) }

    let closest: string | null = null
    let best = REACH
    for (const [key, anchor] of anchors) {
      if (!key.startsWith('npc:') || anchor instanceof Vector3) continue
      const distance = vectors.spot.copy(anchor.position).distanceTo(group.position)
      if (distance < best) { best = distance; closest = key.slice(4) }
    }
    if (closest !== near.current) { near.current = closest; latest.current.onNear(closest) }

    if (!action) return
    const elapsed = now - action.at
    if (action.kind === 'kick' && leg && !reduced) leg.rotation.x -= Math.sin(Math.PI * Math.min(1, elapsed / STRIKE_MS.kick)) * 1.6
    if (!action.landed && elapsed >= IMPACT_MS[action.kind]) {
      action.landed = true
      if (near.current) latest.current.onStrike(near.current, action.kind, group.position.clone())
    }
    if (elapsed >= STRIKE_MS[action.kind]) strike.current = null
  })

  return <group ref={root} position={start.toArray()}>
    <primitive object={model} scale={ROBOT_SCALE} />
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}><ringGeometry args={[0.4, 0.5, 40]} /><meshBasicMaterial color={PLAYER_COLOR} transparent opacity={0.7} /></mesh>
  </group>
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

export default function Office3D({ title, members, verdicts, todos, askPending, blocked, onSelect, onClose }: Office3DProps) {
  const reduced = useMemo(prefersReducedMotion, [])
  const zones = useMemo(() => layoutZones(members), [members])
  const [selected, setSelected] = useState<string | null>(null)
  const [near, setNear] = useState<string | null>(null)
  const [hits, setHits] = useState<Record<string, Hit>>({})
  const [said, setSaid] = useState('')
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
  const desks = useMemo(() => zones.flatMap((zone) => zone.desks.map((desk) => ({ x: desk.x, z: desk.z + 0.75 }))), [zones])
  const start = useMemo(() => new Vector3(0, 0, halfZ + 1.6), [halfZ])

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

  const flyTo = (point: Vector3, distance: number) => {
    focus.current = point
    setFollowing(true)
    setZoom((value) => ({ key: value.key + 1, to: distance }))
  }
  const select = (name: string, { fly = true } = {}) => {
    setSelected(name)
    const robot = anchors.get(`npc:${name}`)
    if (fly && robot && !(robot instanceof Vector3)) flyTo(robot.position, 5.5)
    // Opened by walking up (Enter): return focus to the stage so WASD keeps working after the dialog closes.
    onSelect(name, fly ? listRef.current?.querySelector<HTMLElement>(`[data-member="${CSS.escape(name)}"]`) ?? null : stageRef.current)
  }
  const strike = (name: string, kind: Strike, from: Vector3) => {
    const member = members.find((candidate) => candidate.name === name)
    if (!member) return
    const line = npcReply(member, { strike: kind, verdict: verdicts.get(name), askPending, todos: todos.get(name) })
    const at = performance.now()
    setHits((value) => ({ ...value, [name]: { strike: kind, at, from, line } }))
    setSaid(`${displayName(name)}: ${line}`)
    const timer = window.setTimeout(() => {
      timers.current.delete(timer)
      setHits((value) => { if (value[name]?.at !== at) return value; const next = { ...value }; delete next[name]; return next })
    }, HIT_MS)
    timers.current.add(timer)
  }
  const gameKeysEnabled = () => !blockedRef.current && (document.activeElement === stageRef.current || document.activeElement === document.body)

  // Portal: page sections use transforms/backdrop filters that would trap a fixed overlay.
  return createPortal(<div className="watch" role="dialog" aria-modal="true" aria-label={`${title} 파티 구경하기`}>
    <div ref={stageRef} className="watch__canvas" tabIndex={0} role="application"
      aria-label="3D 사무실. WASD나 방향키로 걷고, 파티원 옆에서 Enter로 업무를 보고, J로 펀치, K로 발차기를 해요.">
      <WebGLBoundary>
        <Canvas shadows dpr={[1, 2]} camera={{ position: [extent * 0.35 * fit, extent * 1.05 * fit, extent * 1.45 * fit], fov: 38 }} onPointerMissed={() => setSelected(null)}>
          <color attach="background" args={['#1a2240']} />
          <fog attach="fog" args={['#1a2240', extent * 2.4 * fit, extent * 4.5 * fit]} />
          <ambientLight intensity={0.45} />
          <hemisphereLight args={['#dfe5ff', '#3a4466', 1.5]} />
          <directionalLight position={[extent * 0.6, extent * 1.4, extent * 0.9]} intensity={2.6} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-extent * 1.2} shadow-camera-right={extent * 1.2} shadow-camera-top={extent * 1.2} shadow-camera-bottom={-extent * 1.2} />
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><circleGeometry args={[extent * 3, 64]} /><meshStandardMaterial color="#2d375c" /></mesh>
          {zones.map((zone) => <RoundedBox key={zone.key} args={[zone.width, 0.06, zone.depth]} radius={0.03} position={[zone.x, 0.03, zone.z]} receiveShadow>
            <meshStandardMaterial color={zone.color} transparent opacity={0.6} />
          </RoundedBox>)}
          <Suspense fallback={null}>
            {zones.map((zone) => <group key={zone.key}>
              {zone.desks.map((desk) => {
                const member = members.find(({ name }) => name === desk.name)!
                const behavior = behaviors.get(member.name)!
                return <group key={desk.name}>
                  <Desk x={desk.x} z={desk.z} color={zone.color} screenOn={behavior.screenOn} />
                  <Robot member={member} color={zone.color} behavior={behavior} home={desk} phase={desk.x + desk.z} hit={hits[member.name]} anchors={anchors} reduced={reduced} onSelect={() => select(member.name)} />
                </group>
              })}
            </group>)}
            <Player start={start} desks={desks} bound={extent * 1.6} enabled={gameKeysEnabled} anchors={anchors} reduced={reduced}
              onMove={(position) => { if (focus.current !== position) flyTo(position, 7) }}
              onNear={setNear} onInteract={(name) => select(name, { fly: false })} onStrike={strike} />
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
      <span ref={labelRef('player')} className="npc-label npc-label--player"><span className="npc-label__name">대표 · 나</span></span>
      {members.map((member) => {
        const hit = hits[member.name]
        return <button key={member.name} ref={labelRef(`npc:${member.name}`)} type="button" tabIndex={-1} onMouseDown={(event) => event.preventDefault()}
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
        <p className="eyebrow">파티 구경하기</p>
        <h2>{title}</h2>
        <p className="watch__help">WASD·방향키로 걷고, 드래그로 돌려 보고, 스크롤로 확대해요.</p>
      </div>
      <button type="button" className="watch__close" onClick={onClose}>닫기</button>
    </header>
    <div className="watch__prompt">
      {near
        ? <p><strong>{displayName(near)}</strong> 옆이에요 · <kbd>Enter</kbd> 업무 보기 · <kbd>J</kbd> 펀치 · <kbd>K</kbd> 발차기</p>
        : <p>파티원에게 다가가 보세요 · <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></p>}
    </div>
    <p className="visually-hidden" aria-live="polite">{said}</p>
    <nav className="watch__roster" aria-label="파티원 목록">
      <ul ref={listRef}>
        {members.map((member) => <li key={member.name}>
          <button type="button" data-member={member.name} aria-pressed={selected === member.name} className={`roster-item roster-item--${member.state}`} onClick={() => select(member.name)}>
            <strong>{displayName(member.name)}</strong><span>{member.statusLabel}</span>
          </button>
        </li>)}
      </ul>
    </nav>
  </div>, document.body)
}

useGLTF.preload(MODEL_URL)
