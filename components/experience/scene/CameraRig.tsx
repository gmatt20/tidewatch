"use client";

import { useRef, type ComponentRef } from "react";
import { useFrame } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useSim } from "./sim";

const AZ_LIMIT = 1.05;
const IDLE_RESUME_S = 9;
const SPEED = 0.35;

/**
 * Orbit with no panning, no going under the floor, and a limited arc. When
 * idle it slowly sways between the azimuth limits; any interaction stops it
 * until the user has been idle for a few seconds.
 */
export function CameraRig({ reduced }: { reduced: boolean }) {
  const simRef = useSim();
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const direction = useRef(1);
  const interacting = useRef(false);

  useFrame(() => {
    const c = controls.current;
    if (!c) return;
    const s = simRef.current;
    const idle = !interacting.current && !s.dragging && s.time - s.lastInteraction > IDLE_RESUME_S;
    c.autoRotate = !reduced && idle;
    const az = c.getAzimuthalAngle();
    if (az > AZ_LIMIT - 0.08) direction.current = -1;
    else if (az < -AZ_LIMIT + 0.08) direction.current = 1;
    // OrbitControls' positive speed rotates toward negative azimuth.
    c.autoRotateSpeed = -direction.current * SPEED;
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enablePan={false}
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={0.6}
      zoomSpeed={0.7}
      minDistance={70}
      maxDistance={240}
      minPolarAngle={0.3}
      maxPolarAngle={1.42}
      minAzimuthAngle={-AZ_LIMIT}
      maxAzimuthAngle={AZ_LIMIT}
      target={[0, 2, 0]}
      onStart={() => {
        interacting.current = true;
        simRef.current.lastInteraction = simRef.current.time;
      }}
      onEnd={() => {
        interacting.current = false;
        simRef.current.lastInteraction = simRef.current.time;
      }}
    />
  );
}
