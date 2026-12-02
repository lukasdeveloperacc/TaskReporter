import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Group } from 'three'
import type { Zone } from './office3d.ts'

function makeTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function steelDeck(width: number, depth: number) {
  const texture = makeTexture(256, 256, (ctx) => {
    ctx.fillStyle = '#29383b'
    ctx.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 2; i++) {
      ctx.fillStyle = ['#52605d', '#54625f'][i]
      ctx.fillRect(2, i * 128 + 2, 252, 124)
      ctx.fillStyle = '#64716b'
      ctx.fillRect(3, i * 128 + 3, 250, 1)
      ctx.fillStyle = '#364544'
      for (const x of [8, 245]) for (const y of [9, 117]) ctx.fillRect(x, i * 128 + y, 3, 3)
    }
    ctx.fillStyle = '#404e4c'
    for (let i = 0; i < 7; i++) ctx.fillRect(204 + i * 5, 108, 2, 9)
  })
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.repeat.set(width / 3.8, depth / 3.8)
  return texture
}

function corridorStrip(width: number) {
  const texture = makeTexture(192, 48, (ctx) => {
    ctx.fillStyle = '#34474a'
    ctx.fillRect(0, 0, 192, 48)
    ctx.fillStyle = '#80958c'
    ctx.fillRect(0, 1, 192, 2)
    ctx.fillRect(0, 45, 192, 2)
    ctx.fillStyle = '#b5ac77'
    for (const x of [81, 93]) {
      ctx.beginPath()
      ctx.moveTo(x, 13); ctx.lineTo(x + 7, 13); ctx.lineTo(x + 16, 24)
      ctx.lineTo(x + 7, 35); ctx.lineTo(x, 35); ctx.lineTo(x + 9, 24)
      ctx.closePath(); ctx.fill()
    }
  })
  texture.wrapS = RepeatWrapping
  texture.repeat.x = width / 3.5
  return texture
}

function operationsDisplay(zones: Zone[], halfX: number, halfZ: number) {
  return makeTexture(1024, 384, (ctx) => {
    ctx.fillStyle = '#102326'
    ctx.fillRect(0, 0, 1024, 384)
    ctx.strokeStyle = '#244448'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let x = 0; x < 1024; x += 32) { ctx.moveTo(x, 0); ctx.lineTo(x, 384) }
    for (let y = 0; y < 384; y += 32) { ctx.moveTo(0, y); ctx.lineTo(1024, y) }
    ctx.stroke()
    ctx.fillStyle = '#f1bf69'
    ctx.fillRect(35, 42, 9, 154)
    ctx.fillStyle = '#91dfca'
    ctx.font = '600 20px monospace'
    ctx.fillText('AGENT ARMY', 64, 68)
    ctx.fillStyle = '#e2f9e8'
    ctx.font = 'bold 52px sans-serif'
    ctx.fillText('사이버부대', 60, 132)
    ctx.fillText('지휘통제실', 60, 196)
    ctx.fillStyle = '#91dfca'
    ctx.font = '23px monospace'
    ctx.fillText('부서 배치도', 64, 278)
    ctx.font = '18px monospace'
    ctx.fillText(zones.length + '개 구역', 64, 315)
    const scale = Math.min(560 / (halfX * 2), 304 / (halfZ * 2))
    for (const zone of zones) {
      const x = 690 + zone.x * scale
      const y = 192 + zone.z * scale
      ctx.fillStyle = zone.color
      ctx.fillRect(x - zone.width * scale / 2, y - zone.depth * scale / 2, zone.width * scale, zone.depth * scale)
      ctx.strokeStyle = '#a8dbca'
      ctx.lineWidth = 2
      ctx.strokeRect(x - zone.width * scale / 2, y - zone.depth * scale / 2, zone.width * scale, zone.depth * scale)
      ctx.fillStyle = '#d8f1df'
      for (const desk of zone.desks) ctx.fillRect(690 + desk.x * scale - 5, 192 + desk.z * scale - 3, 10, 6)
    }
  })
}

function rackPanel() {
  return makeTexture(128, 256, (ctx) => {
    ctx.fillStyle = '#172427'
    ctx.fillRect(0, 0, 128, 256)
    for (let row = 0; row < 8; row++) {
      const y = 6 + row * 30
      ctx.fillStyle = '#3b4947'
      ctx.fillRect(6, y, 116, 25)
      ctx.fillStyle = '#142427'
      for (let x = 12; x < 90; x += 6) ctx.fillRect(x, y + 6, 3, 13)
      ctx.fillStyle = row % 3 === 0 ? '#f4be5c' : '#71dfba'
      ctx.fillRect(98, y + 7, 13, 4)
    }
  })
}

type Triple = [number, number, number]
function Block({ at, size, color }: { at: Triple; size: Triple; color: string }) {
  return <mesh position={at} castShadow receiveShadow><boxGeometry args={size} /><meshStandardMaterial color={color} roughness={0.75} /></mesh>
}

export function OfficeFloor({ zones, halfX, halfZ }: { zones: Zone[]; halfX: number; halfZ: number }) {
  const width = (halfX + 1.7) * 2
  const depth = (halfZ + 2.2) * 2
  const floor = useMemo(() => steelDeck(width, depth), [width, depth])
  const display = useMemo(() => operationsDisplay(zones, halfX, halfZ), [zones, halfX, halfZ])
  const rack = useMemo(rackPanel, [])
  const lane = useMemo(() => corridorStrip(width), [width])
  const rows = [...new Set(zones.map((zone) => zone.z))].sort((a, b) => a - b)
  const corridors = rows.slice(1).map((z, i) => (rows[i] + z) / 2)
  useEffect(() => () => lane.dispose(), [lane])
  useEffect(() => () => floor.dispose(), [floor])
  useEffect(() => () => display.dispose(), [display])
  useEffect(() => () => rack.dispose(), [rack])
  const wall = useRef<Group>(null)
  useFrame(({ camera }) => { if (wall.current) wall.current.visible = camera.position.z > -depth / 2 })
  const screenWidth = Math.min(width * 0.48, 8.8)
  const screenHeight = screenWidth * 0.375
  return <group name="cyber-command-floor">
    <Block at={[0, -0.21, 0]} size={[width, 0.4, depth]} color="#243438" />
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[width, depth]} /><meshStandardMaterial map={floor} roughness={0.85} />
    </mesh>
    {corridors.map((z) => <mesh key={z} position={[0, 0.002, z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[width - 0.5, 0.72]} /><meshStandardMaterial map={lane} roughness={0.85} />
    </mesh>)}
    {zones.map((zone) => <group key={zone.key} position={[zone.x, 0.003, zone.z]}>
      {[-1, 1].map((side) => <group key={side} position={[side * (zone.width / 2 - 0.32), 0, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.08, zone.depth - 0.6]} /><meshBasicMaterial color={zone.color} /></mesh>
        {[-1, 1].map((end) => <mesh key={end} position={[-side * 0.34, 0.001, end * (zone.depth / 2 - 0.32)]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.75, 0.09]} /><meshBasicMaterial color="#deb86e" />
        </mesh>)}
      </group>)}
    </group>)}
    <group ref={wall} name="command-wall" position={[0, 0, -depth / 2]}>
      <Block at={[0, 1.65, 0]} size={[width, 3.3, 0.23]} color="#40504e" />
      <Block at={[0, 0.23, 0.15]} size={[width, 0.46, 0.27]} color="#233135" />
      <Block at={[0, 3.24, 0.15]} size={[width, 0.15, 0.3]} color="#263639" />
      <Block at={[0, 3.13, 0.14]} size={[width - 0.28, 0.045, 0.05]} color="#8adbc7" />
      <Block at={[0, 1.68, 0.22]} size={[screenWidth + 0.22, screenHeight + 0.2, 0.25]} color="#1a282b" />
      <mesh position={[0, 1.68, 0.354]}><planeGeometry args={[screenWidth, screenHeight]} /><meshBasicMaterial map={display} toneMapped={false} /></mesh>
      {[-1, 1].map((side) => <group key={side}>
        {Array.from({ length: Math.max(1, Math.floor((width - screenWidth - 2) / 3)) }, (_, i) => {
          const x = side * (screenWidth / 2 + 1 + i * 1.38)
          return <group key={i} position={[x, 0, 0]}>
            <Block at={[0, 1.08, 0.47]} size={[1.12, 2.16, 0.78]} color="#29383c" />
            <mesh position={[0, 1.1, 0.865]}><planeGeometry args={[0.97, 1.95]} /><meshBasicMaterial map={rack} /></mesh>
            <Block at={[0, 2.19, 0.47]} size={[1.16, 0.06, 0.8]} color="#7d8b7b" />
          </group>
        })}
      </group>)}
    </group>
    {[-1, 1].map((side) => <group key={side}>
      <Block at={[side * (width / 2 - 0.12), 0.14, 0]} size={[0.24, 0.28, depth]} color="#34443f" />
      <Block at={[side * (width / 2 - 0.12), 0.295, 0]} size={[0.09, 0.03, depth - 0.4]} color="#cab072" />
    </group>)}
  </group>
}
