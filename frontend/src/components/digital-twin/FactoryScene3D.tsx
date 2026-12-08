import React, { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Grid, Html, Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { MachineItem } from '../../types';
import { STATUS_COLORS } from './statusColors';

export { STATUS_COLORS };

const FLOOR_ZONES = [
  { name: 'Raw Material Processing', x: -12.5, z: -2.5, w: 3.4, d: 5.5 },
  { name: 'CNC Machining', x: -8.5, z: -2.5, w: 4.0, d: 5.5 },
  { name: 'Hydraulic Pressing', x: -2.5, z: -2.5, w: 4.2, d: 5.5 },
  { name: 'Robotic Assembly', x: 3.5, z: -2.5, w: 4.2, d: 5.5 },
  { name: 'Component Inspection', x: 0.0, z: 3.2, w: 12.0, d: 3.2 },
  { name: 'Surface Finishing', x: -8.5, z: 6.5, w: 5.0, d: 3.8 },
  { name: 'Packaging', x: 10.0, z: 3.2, w: 4.6, d: 4.4 },
];

const SCENE_POSITIONS: Record<string, [number, number, number]> = {
  'CNC-001': [-8.5, 0, -2.5],
  'PRESS-001': [-2.5, 0, -2.5],
  'ROBOT-001': [3.5, 0, -2.5],
  'CONV-001': [0.0, 0, 3.2],
  'COMP-001': [-8.5, 0, 6.5],
  'PACK-001': [10.0, 0, 3.2],
};

const MachineMesh: React.FC<{
  machine: MachineItem;
  selected: boolean;
  dimmed: boolean;
  onSelect: (machineId: string) => void;
}> = ({ machine, selected, dimmed, onSelect }) => {
  const animRef = useRef<THREE.Group>(null);
  const beaconRef = useRef<THREE.Mesh>(null);
  const pos = SCENE_POSITIONS[machine.machineId] || [
    machine.configuration.position3D?.x ?? 0,
    0,
    machine.configuration.position3D?.z ?? 0,
  ];
  const color = STATUS_COLORS[machine.status] || '#6B7280';
  const isOperating = machine.status === 'running' || machine.status === 'warning';
  const prefersReducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    []
  );

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (beaconRef.current) {
      const mat = beaconRef.current.material as THREE.MeshStandardMaterial;
      if (prefersReducedMotion) {
        mat.emissiveIntensity = isOperating ? 0.9 : 0.35;
      } else if (machine.status === 'critical') {
        mat.emissiveIntensity = 1.1 + Math.sin(t * 7) * 0.9;
      } else if (machine.status === 'warning') {
        mat.emissiveIntensity = 0.8 + Math.sin(t * 3.5) * 0.4;
      } else {
        mat.emissiveIntensity = isOperating ? 0.9 : 0.25;
      }
    }

    if (prefersReducedMotion || !animRef.current || !isOperating) return;
    if (machine.type === 'cnc') {
      animRef.current.rotation.y = t * 6;
    } else if (machine.type === 'hydraulic_press') {
      animRef.current.position.y = 1.45 + Math.sin(t * 2.2) * 0.28;
    } else if (machine.type === 'robotic_arm') {
      animRef.current.rotation.y = Math.sin(t * 1.3) * 0.65;
    } else if (machine.type === 'conveyor') {
      animRef.current.position.x = ((t * 1.4) % 8) - 4;
    } else if (machine.type === 'compressor') {
      animRef.current.rotation.z = t * 5;
    } else if (machine.type === 'packaging') {
      animRef.current.position.y = 1.35 + Math.abs(Math.sin(t * 1.8)) * 0.22;
    }
  });

  const opacity = dimmed ? 0.25 : 1;

  return (
    <group
      position={pos}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(machine.machineId);
      }}
    >
      {/* Machine Base Pad */}
      <mesh position={[0, 0.08, 0]} receiveShadow>
        <boxGeometry args={[2.8, 0.16, 2.4]} />
        <meshStandardMaterial
          color={selected ? '#00D5FF' : '#252E37'}
          metalness={0.5}
          roughness={0.4}
          transparent={dimmed}
          opacity={opacity}
        />
      </mesh>

      {/* Selection Ring */}
      {selected && (
        <mesh position={[0, 0.17, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.65, 1.85, 36]} />
          <meshBasicMaterial color="#00D5FF" />
        </mesh>
      )}

      {/* Machine-specific Industrial Geometry */}
      {machine.type === 'cnc' && (
        <group>
          <mesh position={[0, 1.05, 0]} castShadow>
            <boxGeometry args={[2.2, 1.8, 1.8]} />
            <meshStandardMaterial color="#e6e6e6" metalness={0.6} roughness={0.35} transparent={dimmed} opacity={opacity} />
          </mesh>
          <mesh position={[0, 1.0, 0.92]}>
            <planeGeometry args={[1.4, 1.0]} />
            <meshStandardMaterial color="#0E171E" emissive={color} emissiveIntensity={0.22} />
          </mesh>
          <group ref={animRef} position={[0, 1.2, 0]}>
            <mesh>
              <cylinderGeometry args={[0.16, 0.16, 0.7, 16]} />
              <meshStandardMaterial color="#00D5FF" metalness={0.8} roughness={0.2} />
            </mesh>
          </group>
        </group>
      )}

      {machine.type === 'hydraulic_press' && (
        <group>
          <mesh position={[-0.95, 1.35, 0]} castShadow>
            <boxGeometry args={[0.35, 2.5, 1.6]} />
            <meshStandardMaterial color="#e6e6e6" metalness={0.65} roughness={0.35} transparent={dimmed} opacity={opacity} />
          </mesh>
          <mesh position={[0.95, 1.35, 0]} castShadow>
            <boxGeometry args={[0.35, 2.5, 1.6]} />
            <meshStandardMaterial color="#e6e6e6" metalness={0.65} roughness={0.35} transparent={dimmed} opacity={opacity} />
          </mesh>
          <mesh position={[0, 2.45, 0]} castShadow>
            <boxGeometry args={[2.3, 0.45, 1.7]} />
            <meshStandardMaterial color="#FF8A32" metalness={0.4} roughness={0.45} transparent={dimmed} opacity={opacity} />
          </mesh>
          <group ref={animRef} position={[0, 1.45, 0]}>
            <mesh castShadow>
              <boxGeometry args={[1.4, 0.45, 1.2]} />
              <meshStandardMaterial color="#9BAAB6" metalness={0.8} roughness={0.25} />
            </mesh>
          </group>
        </group>
      )}

      {machine.type === 'robotic_arm' && (
        <group>
          <mesh position={[0, 0.4, 0]} castShadow>
            <cylinderGeometry args={[0.6, 0.75, 0.65, 20]} />
            <meshStandardMaterial color="#e6e6e6" metalness={0.6} roughness={0.35} />
          </mesh>
          <group ref={animRef} position={[0, 0.75, 0]}>
            <mesh position={[0, 0.6, 0]} rotation={[0.25, 0, 0]} castShadow>
              <boxGeometry args={[0.35, 1.25, 0.35]} />
              <meshStandardMaterial color="#FF8A32" metalness={0.45} roughness={0.4} />
            </mesh>
            <mesh position={[0.45, 1.25, 0.2]} rotation={[0, 0, -0.7]} castShadow>
              <boxGeometry args={[0.25, 1.1, 0.25]} />
              <meshStandardMaterial color="#F3F6F8" metalness={0.6} roughness={0.3} />
            </mesh>
          </group>
        </group>
      )}

      {machine.type === 'conveyor' && (
        <group>
          <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
            <boxGeometry args={[10.5, 0.25, 1.3]} />
            <meshStandardMaterial color="#e8fcee" metalness={0.6} roughness={0.4} />
          </mesh>
          <mesh position={[0, 1.15, 0]}>
            <boxGeometry args={[1.4, 1.2, 1.55]} />
            <meshStandardMaterial color="#171D23" metalness={0.5} roughness={0.3} wireframe />
          </mesh>
          <group ref={animRef} position={[0, 0.8, 0]}>
            <mesh castShadow>
              <boxGeometry args={[0.45, 0.3, 0.45]} />
              <meshStandardMaterial color="#00D5FF" emissive="#00D5FF" emissiveIntensity={0.4} />
            </mesh>
          </group>
        </group>
      )}

      {machine.type === 'compressor' && (
        <group>
          <mesh position={[-0.5, 0.9, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.55, 0.55, 1.5, 20]} />
            <meshStandardMaterial color="#e6e6e6" metalness={0.65} roughness={0.35} />
          </mesh>
          <mesh position={[0.6, 1.0, 0]} castShadow>
            <boxGeometry args={[1.0, 1.5, 1.3]} />
            <meshStandardMaterial color="#34414C" metalness={0.6} roughness={0.4} />
          </mesh>
          <group ref={animRef} position={[0.6, 1.1, 0.68]}>
            <mesh>
              <cylinderGeometry args={[0.35, 0.35, 0.08, 8]} />
              <meshStandardMaterial color="#00D5FF" />
            </mesh>
          </group>
        </group>
      )}

      {machine.type === 'packaging' && (
        <group>
          <mesh position={[0, 0.85, 0]} castShadow>
            <boxGeometry args={[2.4, 1.4, 1.9]} />
            <meshStandardMaterial color="#e6e6e6" metalness={0.55} roughness={0.35} />
          </mesh>
          <group ref={animRef} position={[0, 1.5, 0]}>
            <mesh>
              <boxGeometry args={[1.4, 0.25, 1.4]} />
              <meshStandardMaterial color="#00D5FF" metalness={0.6} roughness={0.3} />
            </mesh>
          </group>
        </group>
      )}

      {/* Status Beacon Tower */}
      <mesh ref={beaconRef} position={[1.05, 2.55, 0.85]}>
        <sphereGeometry args={[0.2, 16, 16]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.9} />
      </mesh>
      <mesh position={[1.05, 1.85, 0.85]}>
        <cylinderGeometry args={[0.04, 0.04, 1.4, 8]} />
        <meshStandardMaterial color="#9BAAB6" metalness={0.8} />
      </mesh>

      {/* Overhead SCADA Tag */}
      <Html position={[0, 3.05, 0]} center distanceFactor={16} zIndexRange={[10, 0]}>
        <button
          onClick={() => onSelect(machine.machineId)}
          className={`whitespace-nowrap rounded border px-2 py-0.5 font-mono text-[10px] font-bold shadow-lg transition ${
            selected
              ? 'border-[#00D5FF] bg-[#101418] text-[#00D5FF]'
              : 'border-[#34414C] bg-[#171D23]/90 text-[#F3F6F8] hover:border-[#00D5FF]'
          }`}
        >
          <span
            className="mr-1.5 inline-block h-2 w-2 rounded-full"
            style={{ backgroundColor: color }}
          />
          {machine.machineId} · {machine.currentHealth.score.toFixed(0)}%
        </button>
      </Html>
    </group>
  );
};

export const FactoryScene3D: React.FC<{
  machines: MachineItem[];
  selectedId: string | null;
  zoneFilter: string;
  statusFilter: string;
  cameraResetKey: number;
  onSelect: (machineId: string) => void;
}> = ({ machines, selectedId, zoneFilter, statusFilter, cameraResetKey, onSelect }) => {
  const controlsRef = useRef<React.ComponentRef<typeof OrbitControls>>(null);

  React.useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.reset();
    }
  }, [cameraResetKey]);

  const flowLinePoints = useMemo<Array<[number, number, number]>>(
    () => [
      [-8.5, 0.12, -2.5],
      [-2.5, 0.12, -2.5],
      [3.5, 0.12, -2.5],
      [3.5, 0.12, 3.2],
      [0.0, 0.12, 3.2],
      [10.0, 0.12, 3.2],
    ],
    []
  );

  return (
    <Canvas
      shadows
      camera={{ position: [0, 15, 20], fov: 46 }}
      className="h-full w-full bg-[#101418]"
      onPointerMissed={() => onSelect('')}
    >
      <color attach="background" args={['#101418']} />
      <fog attach="fog" args={['#101418', 28, 65]} />

      <ambientLight intensity={0.55} />
      <hemisphereLight args={['#8be9fd', '#171d23', 0.55]} />
      <directionalLight position={[12, 22, 14]} intensity={1.2} castShadow />
      <pointLight position={[-10, 8, -4]} intensity={0.8} color="#00D5FF" />
      <pointLight position={[8, 8, 5]} intensity={0.6} color="#FF8A32" />

      {/* Factory Floor & Industrial Grid */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 1.5]} receiveShadow>
        <planeGeometry args={[36, 22]} />
        <meshStandardMaterial color="#141A20" roughness={0.85} metalness={0.2} />
      </mesh>
      <Grid
        args={[36, 22]}
        position={[0, 0.0, 1.5]}
        cellSize={1}
        cellColor="#202830"
        sectionSize={4}
        sectionColor="#34414C"
        fadeDistance={42}
      />

      {/* 7 Automotive Production Stage Zones */}
      {FLOOR_ZONES.map((z) => {
        const activeZone = zoneFilter === 'all' || zoneFilter === z.name;
        return (
          <group key={z.name} position={[z.x, 0.01, z.z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[z.w, z.d]} />
              <meshBasicMaterial
                color={activeZone ? '#00D5FF' : '#34414C'}
                transparent
                opacity={activeZone ? 0.07 : 0.02}
              />
            </mesh>
            <Html position={[0, 0.05, z.d / 2 + 0.35]} center distanceFactor={20} zIndexRange={[10, 0]}>
              <span className="whitespace-nowrap rounded bg-[#171D23]/80 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-[#9BAAB6]">
                {z.name}
              </span>
            </Html>
          </group>
        );
      })}

      {/* Production Line Material Flow Path */}
      <Line points={flowLinePoints} color="#00D5FF" lineWidth={2} />

      {/* Interactive Machines */}
      {machines.map((m) => {
        const matchesZone = zoneFilter === 'all' || m.productionStage === zoneFilter;
        const matchesStatus = statusFilter === 'all' || m.status === statusFilter;
        return (
          <MachineMesh
            key={m.machineId}
            machine={m}
            selected={selectedId === m.machineId}
            dimmed={!matchesZone || !matchesStatus}
            onSelect={onSelect}
          />
        );
      })}

      <OrbitControls
        ref={controlsRef}
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI / 2.15}
        minDistance={6}
        maxDistance={38}
      />
    </Canvas>
  );
};
