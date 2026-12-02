import { createPortal } from 'react-dom'
import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, OrbitControls, RoundedBox, useAnimations, useGLTF } from '@react-three/drei'
import { LoopOnce, Vector3, type Group, type Mesh, type MeshStandardMaterial, type Object3D } from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { Review } from '../../shared/contract.ts'
import type { EmployeeView } from './office.ts'
import { layoutZones, npcBehavior, type NpcBehavior } from './office3d.ts'
import './office3d.css'

const MODEL_URL = '/models/robot.glb'
const ROBOT_SCALE = 0.32
const LABEL_HEIGHT = 2.05
const LABEL_SCALE_DISTANCE = 11

type Anchors = Map<string, Object3D | Vector3>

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

export type Office3DProps = {
  title: string
  members: EmployeeView[]
  verdicts: Map<string, Review['verdict']>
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

function Desk({ x, z, color, screenOn }: { x: number; z: number; color: string; screenOn: boolean }) {
  return <group position={[x, 0, z + 0.75]}>
    <RoundedBox args={[1.5, 0.08, 0.75]} radius={0.03} position={[0, 0.74, 0]} castShadow receiveShadow><meshStandardMaterial color="#3a4566" roughness={0.6} /></RoundedBox>
    {[[-0.68, -0.3], [0.68, -0.3], [-0.68, 0.3], [0.68, 0.3]].map(([lx, lz]) => <mesh key={`${lx}${lz}`} position={[lx, 0.36, lz]} castShadow><boxGeometry args={[0.06, 0.72, 0.06]} /><meshStandardMaterial color="#232b42" /></mesh>)}
    <group position={[0, 1.08, 0.12]}>
      <RoundedBox args={[0.78, 0.48, 0.05]} radius={0.02} castShadow><meshStandardMaterial color="#1a2033" /></RoundedBox>
      <mesh position={[0, 0, -0.03]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.7, 0.4]} />
        <meshStandardMaterial color={screenOn ? '#7be6bd' : '#11162a'} emissive={screenOn ? '#3fcf9b' : '#000000'} emissiveIntensity={screenOn ? 1.6 : 0} />
      </mesh>
      <mesh position={[0, -0.3, 0]}><boxGeometry args={[0.08, 0.14, 0.08]} /><meshStandardMaterial color="#232b42" /></mesh>
    </group>
    <mesh position={[0.62, 0.79, -0.22]} castShadow><cylinderGeometry args={[0.07, 0.06, 0.1, 12]} /><meshStandardMaterial color={color} /></mesh>
  </group>
}

function Robot({ member, color, behavior, home, phase, selected, anchors, reduced, onSelect }: { member: EmployeeView; color: string; behavior: NpcBehavior; home: { x: number; z: number }; phase: number; selected: boolean; anchors: Anchors; reduced: boolean; onSelect: () => void }) {
  const { scene, animations } = useGLTF(MODEL_URL)
  const tint = member.state === 'gone' ? '#6b7280' : member.state === 'away' ? '#8f86c9' : undefined
  // Clone once: useAnimations caches actions bound to the first clone's bones.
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
  useEffect(() => { body?.color.set(tint ?? color) }, [body, tint, color])
  const root = useRef<Group>(null)
  const { actions } = useAnimations(animations, root)
  useEffect(() => {
    const key = `npc:${member.name}`
    if (root.current) anchors.set(key, root.current)
    return () => { anchors.delete(key) }
  }, [anchors, member.name])
  useEffect(() => {
    const action = actions[behavior.clip]
    if (!action) return
    action.reset().fadeIn(0.35).play()
    action.timeScale = reduced ? 0 : 1
    if (behavior.clip === 'Sitting') { action.setLoop(LoopOnce, 1); action.clampWhenFinished = true }
    return () => { action.fadeOut(0.35) }
  }, [actions, behavior.clip, reduced])
  useFrame(({ clock }) => {
    const group = root.current
    if (!group) return
    if (!behavior.wander) { group.position.set(home.x, 0, home.z); group.rotation.y = 0; return }
    // Waiting members stroll a small loop beside their desk.
    const t = clock.elapsedTime * 0.45 + phase
    group.position.set(home.x + Math.cos(t) * 0.7, 0, home.z - 0.2 + Math.sin(t) * 0.45)
    group.rotation.y = -t
  })
  return <group ref={root} position={[home.x, 0, home.z]} onClick={(event) => { event.stopPropagation(); onSelect() }}
    onPointerOver={(event) => { event.stopPropagation(); document.body.style.cursor = 'pointer' }} onPointerOut={() => { document.body.style.cursor = '' }}>
    <primitive object={model} scale={ROBOT_SCALE} />
    {selected && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}><ringGeometry args={[0.45, 0.58, 40]} /><meshBasicMaterial color="#f5c451" /></mesh>}
  </group>
}

function CameraRig({ focus, reduced }: { focus: Vector3 | null; reduced: boolean }) {
  const controls = useThree((state) => state.controls) as unknown as { target: Vector3; update: () => void } | null
  const camera = useThree((state) => state.camera)
  const goal = useRef<{ target: Vector3; position: Vector3 } | null>(null)
  useEffect(() => {
    if (!focus || !controls) return
    const offset = camera.position.clone().sub(controls.target).setLength(5.5)
    goal.current = { target: focus.clone().setY(1), position: focus.clone().setY(1).add(offset) }
  }, [focus, controls, camera])
  useFrame(() => {
    if (!goal.current || !controls) return
    const alpha = reduced ? 1 : 0.08
    controls.target.lerp(goal.current.target, alpha)
    camera.position.lerp(goal.current.position, alpha)
    controls.update()
    if (camera.position.distanceTo(goal.current.position) < 0.02) goal.current = null
  })
  return null
}

export default function Office3D({ title, members, verdicts, askPending, blocked, onSelect, onClose }: Office3DProps) {
  const reduced = useMemo(prefersReducedMotion, [])
  const zones = useMemo(() => layoutZones(members), [members])
  const spots = new Map(zones.flatMap((zone) => zone.desks.map((desk) => [desk.name, desk] as const)))
  const [selected, setSelected] = useState<string | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const halfX = Math.max(4.5, ...zones.map((zone) => Math.abs(zone.x) + zone.width / 2))
  const halfZ = Math.max(4.5, ...zones.map((zone) => Math.abs(zone.z) + zone.depth / 2))
  const extent = Math.hypot(halfX, halfZ)
  // Narrow (portrait) screens need the camera further back to fit the same floor width.
  const fit = useMemo(() => Math.min(2.2, Math.max(1, 1.4 / (window.innerWidth / window.innerHeight))), [])
  const focusSpot = selected ? spots.get(selected) : undefined
  const focus = useMemo(() => focusSpot ? new Vector3(focusSpot.x, 0, focusSpot.z) : null, [focusSpot?.x, focusSpot?.z])
  const anchors = useMemo<Anchors>(() => new Map(), [])
  const labels = useMemo(() => new Map<string, HTMLElement>(), [])
  for (const zone of zones) anchors.set(`zone:${zone.key}`, new Vector3(zone.x, 0.1, zone.z + zone.depth / 2))
  const labelRef = (key: string) => (element: HTMLElement | null) => { if (element) labels.set(key, element); else labels.delete(key) }
  const behaviors = new Map(members.map((member) => [member.name, npcBehavior(member, { verdict: verdicts.get(member.name), askPending, reducedMotion: reduced })]))

  useEffect(() => { closeRef.current?.focus() }, [])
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

  const select = (name: string) => {
    setSelected(name)
    onSelect(name, listRef.current?.querySelector<HTMLElement>(`[data-member="${CSS.escape(name)}"]`) ?? null)
  }

  // Portal: page sections use transforms/backdrop filters that would trap a fixed overlay.
  return createPortal(<div className="watch" role="dialog" aria-modal="true" aria-label={`${title} 파티 구경하기`}>
    <div className="watch__canvas" aria-hidden="true">
      <WebGLBoundary>
        <Canvas shadows dpr={[1, 2]} camera={{ position: [extent * 0.35 * fit, extent * 1.05 * fit, extent * 1.45 * fit], fov: 38 }} onPointerMissed={() => setSelected(null)}>
          <color attach="background" args={['#0c1020']} />
          <fog attach="fog" args={['#0c1020', extent * 2 * fit, extent * 4 * fit]} />
          <hemisphereLight args={['#b8c4ff', '#141a2c', 0.7]} />
          <directionalLight position={[extent * 0.6, extent * 1.4, extent * 0.9]} intensity={1.6} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-extent * 1.2} shadow-camera-right={extent * 1.2} shadow-camera-top={extent * 1.2} shadow-camera-bottom={-extent * 1.2} />
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><circleGeometry args={[extent * 3, 64]} /><meshStandardMaterial color="#141a2c" /></mesh>
          {zones.map((zone) => <group key={zone.key}>
            <RoundedBox args={[zone.width, 0.06, zone.depth]} radius={0.03} position={[zone.x, 0.03, zone.z]} receiveShadow>
              <meshStandardMaterial color={zone.color} transparent opacity={0.35} />
            </RoundedBox>
          </group>)}
          <Suspense fallback={null}>
            {zones.map((zone) => <group key={zone.key}>
              {zone.desks.map((desk) => {
                const member = members.find(({ name }) => name === desk.name)!
                const behavior = behaviors.get(member.name)!
                return <group key={desk.name}>
                  <Desk x={desk.x} z={desk.z} color={zone.color} screenOn={behavior.screenOn} />
                  <Robot member={member} color={zone.color} behavior={behavior} home={desk} phase={desk.x + desk.z} selected={selected === member.name} anchors={anchors} reduced={reduced} onSelect={() => select(member.name)} />
                </group>
              })}
            </group>)}
            <ContactShadows position={[0, 0.02, 0]} scale={extent * 3} opacity={0.45} blur={2.4} far={4} />
          </Suspense>
          <OrbitControls makeDefault enableDamping={!reduced} maxPolarAngle={Math.PI * 0.44} minDistance={3.5} maxDistance={extent * 2.6 * fit} autoRotate={!reduced && selected === null} autoRotateSpeed={0.35} />
          <CameraRig focus={focus} reduced={reduced} />
          <LabelSync anchors={anchors} labels={labels} />
        </Canvas>
      </WebGLBoundary>
    </div>
    <div className="watch__labels" aria-hidden="true">
      {zones.map((zone) => <span key={zone.key} ref={labelRef(`zone:${zone.key}`)} data-hang="" className="zone-label" style={{ borderColor: zone.color }}>{zone.name}</span>)}
      {members.map((member) => <button key={member.name} ref={labelRef(`npc:${member.name}`)} type="button" tabIndex={-1}
        className={`npc-label npc-label--${member.state}${selected === member.name ? ' npc-label--selected' : ''}`} onClick={() => select(member.name)}>
        <span className="npc-label__emote">{behaviors.get(member.name)!.emote}</span>
        <span className="npc-label__name">{displayName(member.name)}</span>
        <span className="npc-label__status">{member.statusLabel}</span>
      </button>)}
    </div>
    <header className="watch__hud">
      <div>
        <p className="eyebrow">파티 구경하기</p>
        <h2>{title}</h2>
        <p className="watch__help">드래그로 돌려 보고, 스크롤로 확대해요. 파티원을 누르면 하는 일을 볼 수 있어요.</p>
      </div>
      <button ref={closeRef} type="button" className="watch__close" onClick={onClose}>닫기</button>
    </header>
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
