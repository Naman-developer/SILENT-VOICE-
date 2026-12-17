import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, OrbitControls } from "@react-three/drei";
import { useRef } from "react";
import * as THREE from "three";

type Props = { sign: string };

function AnimatedHand({ motion }: { motion: "wave" | "thanks" | "idle" }) {
  const wrist = useRef<THREE.Group>(null);
  const fingers = useRef<(THREE.Group | null)[]>([]);
  const thumb = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const active = motion !== "idle";
    if (wrist.current) {
      // HELLO: clear side-to-side wrist wave. THANK YOU: gentle forward/up wrist movement.
      wrist.current.rotation.z =
        motion === "wave" ? Math.sin(t * 7) * 0.42 :
        motion === "thanks" ? -0.18 + Math.sin(t * 3.2) * 0.2 :
        Math.sin(t * 1.6) * 0.025;
      wrist.current.rotation.x =
        motion === "wave" ? Math.sin(t * 5) * 0.2 :
        motion === "thanks" ? -0.3 + Math.sin(t * 3.2) * 0.12 :
        Math.sin(t * 1.2) * 0.015;
    }
    fingers.current.forEach((finger, index) => {
      if (!finger) return;
      const phase = t * (motion === "wave" ? 6 : motion === "thanks" ? 3.2 : 1.5) + index * 0.65;
      const amount = motion === "wave" ? 0.23 : motion === "thanks" ? 0.13 : 0.035;
      finger.rotation.z = Math.sin(phase) * amount;
      finger.rotation.x = Math.cos(phase * 0.8) * (active ? 0.12 : 0.015);
    });
    if (thumb.current) {
      const speed = motion === "wave" ? 6 : motion === "thanks" ? 3.2 : 1.5;
      const amount = motion === "wave" ? 0.2 : motion === "thanks" ? 0.12 : 0.025;
      thumb.current.rotation.z = -0.25 + Math.sin(t * speed) * amount;
    }
  });

  const skin = "#f2bd91";
  return (
    <group ref={wrist}>
      <mesh position={[0, -0.055, 0.015]} scale={[0.19, 0.22, 0.075]}>
        <sphereGeometry args={[1, 20, 16]} />
        <meshStandardMaterial color={skin} roughness={0.78} />
      </mesh>
      {[-0.115, -0.038, 0.038, 0.115].map((x, index) => (
        <group key={index} ref={(node) => { fingers.current[index] = node; }} position={[x, -0.13, 0.025]}>
          <mesh position={[0, -0.065, 0]}>
            <capsuleGeometry args={[0.027, 0.09, 5, 8]} />
            <meshStandardMaterial color={skin} roughness={0.78} />
          </mesh>
          <mesh position={[0, -0.14, 0.002]}>
            <sphereGeometry args={[0.026, 12, 10]} />
            <meshStandardMaterial color={skin} roughness={0.78} />
          </mesh>
        </group>
      ))}
      <group ref={thumb} position={[-0.15, -0.035, 0.035]} rotation={[0, 0, -0.45]}>
        <mesh position={[-0.025, -0.055, 0]}>
          <capsuleGeometry args={[0.03, 0.075, 5, 8]} />
          <meshStandardMaterial color={skin} roughness={0.78} />
        </mesh>
      </group>
    </group>
  );
}

function CartoonAvatar({ sign }: Props) {
  const body = useRef<THREE.Group>(null);
  const leftArm = useRef<THREE.Group>(null);
  const rightArm = useRef<THREE.Group>(null);
  const normalizedSign = sign.trim().toUpperCase().replace(/[^A-Z ]/g, "");
  const waving = normalizedSign === "HELLO";
  const thanking = normalizedSign === "THANK YOU" || normalizedSign === "THANKYOU" || normalizedSign === "THANKS";

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (body.current) body.current.position.y = -0.65 + Math.sin(t * 2) * 0.025;
    // Rotate the whole right arm up toward the face for HELLO instead of letting it hang down.
    if (rightArm.current) {
      rightArm.current.rotation.z = waving
        ? 2.05 + Math.sin(t * 7) * 0.1
        : thanking
          ? 0.28 + Math.sin(t * 3.2) * 0.14
          : -0.15;
      rightArm.current.rotation.x = thanking ? -0.22 + Math.sin(t * 3.2) * 0.08 : 0;
    }
    if (leftArm.current) {
      leftArm.current.rotation.z = thanking ? -0.18 + Math.sin(t * 3.2) * 0.1 : 0.15;
      leftArm.current.rotation.x = thanking ? -0.18 : 0;
    }
  });

  const skin = "#f2bd91";
  return (
    <group ref={body} position={[0, -0.65, 0]}>
      <mesh position={[0, 1.65, 0]}>
        <sphereGeometry args={[0.43, 32, 32]} />
        <meshStandardMaterial color={skin} />
      </mesh>
      {[-0.15, 0.15].map((x) => (
        <mesh key={x} position={[x, 1.72, 0.38]}>
          <sphereGeometry args={[0.045, 16, 16]} />
          <meshStandardMaterial color="#263238" />
        </mesh>
      ))}
      <mesh position={[0, 0.75, 0]}>
        <capsuleGeometry args={[0.32, 0.65, 8, 16]} />
        <meshStandardMaterial color="#318578" />
      </mesh>
      <group ref={leftArm} position={[-0.34, 1.05, 0]}>
        <mesh position={[-0.18, -0.25, 0]}>
          <capsuleGeometry args={[0.105, 0.42, 6, 12]} />
          <meshStandardMaterial color={skin} />
        </mesh>
        <group position={[-0.18, -0.49, 0]}><AnimatedHand motion={thanking ? "thanks" : "idle"} /></group>
      </group>
      <group ref={rightArm} position={[0.34, 1.05, 0]}>
        <mesh position={[0.18, -0.25, 0]}>
          <capsuleGeometry args={[0.105, 0.42, 6, 12]} />
          <meshStandardMaterial color={skin} />
        </mesh>
        <group position={[0.18, -0.49, 0]}><AnimatedHand motion={waving ? "wave" : thanking ? "thanks" : "idle"} /></group>
      </group>
      {[-0.16, 0.16].map((x) => (
        <mesh key={x} position={[x, 0.12, 0]}>
          <capsuleGeometry args={[0.12, 0.55, 6, 12]} />
          <meshStandardMaterial color="#40566b" />
        </mesh>
      ))}
    </group>
  );
}

export default function AvatarStage({ sign }: Props) {
  return (
    <div style={{ width: "100%", height: 340 }}>
      <Canvas camera={{ position: [0, 1.1, 4.5], fov: 40 }}>
        <color attach="background" args={["#f4f8f7"]} />
        <ambientLight intensity={1.5} />
        <directionalLight position={[3, 5, 4]} intensity={2} />
        <CartoonAvatar sign={sign} />
        <Environment preset="city" />
        <OrbitControls enablePan={false} minDistance={3} maxDistance={6} />
      </Canvas>
    </div>
  );
}
