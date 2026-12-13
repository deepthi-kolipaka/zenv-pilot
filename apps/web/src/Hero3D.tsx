
import { Suspense, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float, OrbitControls } from "@react-three/drei";
import type { Group } from "three";

function Sculpture() {
  const group = useRef<Group>(null);

  useFrame((_, delta) => {
    if (group.current) {
      group.current.rotation.y += delta * 0.16;
    }
  });

  return (
    <Float speed={1.2} rotationIntensity={0.12} floatIntensity={0.35}>
      <group ref={group}>
        <mesh>
          <torusKnotGeometry args={[1, 0.27, 220, 32, 2, 3]} />
          <meshStandardMaterial
            color="#c9a66b"
            metalness={0.92}
            roughness={0.19}
          />
        </mesh>

        <mesh rotation={[Math.PI / 2, 0, 0]} scale={1.55}>
          <torusGeometry args={[1, 0.018, 16, 120]} />
          <meshStandardMaterial
            color="#f2dfb5"
            metalness={1}
            roughness={0.16}
          />
        </mesh>

        <mesh position={[0, 0, 0.15]}>
          <sphereGeometry args={[0.12, 32, 32]} />
          <meshStandardMaterial
            color="#ffffff"
            metalness={1}
            roughness={0.1}
          />
        </mesh>
      </group>
    </Float>
  );
}

export default function Hero3D() {
  return (
    <div className="hero-3d">
      <Canvas camera={{ position: [0, 0, 5], fov: 42 }}>
        <Suspense fallback={null}>
          <ambientLight intensity={0.8} />
          <directionalLight position={[4, 5, 5]} intensity={3} />
          <pointLight position={[-4, -2, 2]} color="#b88b50" intensity={15} />
          <pointLight position={[3, 2, -3]} color="#6b8cff" intensity={8} />

          <Sculpture />

          <OrbitControls
            enablePan={false}
            enableZoom={false}
            enableRotate={true}
            autoRotate={false}
            rotateSpeed={0.7}
          />
        </Suspense>
      </Canvas>
      <div className="hero-3d-hint">DRAG TO EXPLORE</div>
    </div>
  );
}
