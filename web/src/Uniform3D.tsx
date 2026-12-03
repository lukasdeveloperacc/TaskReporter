import { createPortal } from '@react-three/fiber'
import { useMemo } from 'react'
import type { Object3D } from 'three'

type UniformRank = 'commander' | 'officer' | 'trooper'

export function Uniform3D({ model, rank, insignia }: { model: Object3D; rank: UniformRank; insignia: string }) {
  const head = useMemo(() => model.getObjectByName('Head'), [model])
  const torso = useMemo(() => model.getObjectByName('Torso_1'), [model])
  const beret = rank === 'commander' ? '#982f42' : '#263753'

  return <>
    {head && createPortal(<group scale={0.01}>
      {rank === 'trooper' ? <group position={[0, 0.79, -0.05]}>
        <mesh scale={[1, 0.74, 0.96]} castShadow>
          <sphereGeometry args={[1.47, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#56633d" flatShading />
        </mesh>
        <mesh position={[0, -0.05, 0]} scale={[1, 1, 0.97]}>
          <cylinderGeometry args={[1.46, 1.42, 0.15, 14]} />
          <meshStandardMaterial color="#272f25" />
        </mesh>
        <mesh position={[0, 0.04, 1.43]}>
          <boxGeometry args={[0.52, 0.35, 0.13]} />
          <meshStandardMaterial color={insignia} />
        </mesh>
      </group> : <group position={[0.08, 1.38, 0]} rotation={[0.09, 0, -0.13]}>
        <mesh position={[0, 0.19, -0.1]} scale={[1.09, 1, 0.9]} castShadow>
          <cylinderGeometry args={[1.07, 1.35, 0.39, 14]} />
          <meshStandardMaterial color={beret} flatShading />
        </mesh>
        <mesh position={[-0.03, -0.04, -0.02]}>
          <cylinderGeometry args={[1.18, 1.14, 0.14, 14]} />
          <meshStandardMaterial color="#242929" />
        </mesh>
        <mesh position={[-0.35, 0.13, 1.10]} rotation={[0, 0, Math.PI / 4]}>
          <boxGeometry args={[0.31, 0.31, 0.12]} />
          <meshStandardMaterial color={insignia} metalness={0.3} />
        </mesh>
      </group>}
    </group>, head)}
    {torso && createPortal(<group scale={0.01}>
      <mesh position={[0, -0.17, 0.54]} castShadow>
        <boxGeometry args={[1.49, 1.02, 0.36]} />
        <meshStandardMaterial color="#3f492f" />
      </mesh>
      {[-0.48, 0, 0.48].map((x) => <mesh key={x} position={[x, -0.42, 0.79]}>
        <boxGeometry args={[0.39, 0.38, 0.19]} />
        <meshStandardMaterial color="#64734b" />
      </mesh>)}
      <mesh position={[-0.41, 0.11, 0.73]}>
        <boxGeometry args={[0.36, 0.18, 0.08]} />
        <meshStandardMaterial color={insignia} />
      </mesh>
    </group>, torso)}
  </>
}
