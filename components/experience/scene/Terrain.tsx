"use client";

import { Edges, MeshReflectorMaterial } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { COLORS, FLOOR_Y, LAYOUT, ROOT_OFFSET, yFt } from "./constants";

type BlockProps = {
  x: [number, number];
  y: [number, number];
  z?: [number, number];
  color: string;
  edges?: number;
  roughness?: number;
  emissive?: string;
  emissiveIntensity?: number;
  receiveShadow?: boolean;
  castShadow?: boolean;
};

/** An axis-aligned box given by its extents in local scene units. */
export function Block({
  x,
  y,
  z = [LAYOUT.z0, LAYOUT.z1],
  color,
  edges = 0,
  roughness = 0.9,
  emissive,
  emissiveIntensity = 0,
  receiveShadow = true,
  castShadow = false,
}: BlockProps) {
  const size: [number, number, number] = [x[1] - x[0], y[1] - y[0], z[1] - z[0]];
  return (
    <mesh
      position={[(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2]}
      receiveShadow={receiveShadow}
      castShadow={castShadow}
    >
      <boxGeometry args={size} />
      <meshStandardMaterial
        color={color}
        roughness={roughness}
        metalness={0}
        flatShading
        emissive={emissive ?? "#000000"}
        emissiveIntensity={emissiveIntensity}
      />
      {edges > 0 && <Edges color={COLORS.hairline} transparent opacity={edges} lineWidth={1} />}
    </mesh>
  );
}

/** The cut-away block of land and seabed, sitting on a dark plinth. */
export function Terrain({ streetFt }: { streetFt: number }) {
  const L = LAYOUT;
  const base = yFt(L.baseFt);
  const street = yFt(streetFt);
  const walk = yFt(streetFt + L.walkAboveStreetFt);
  const lot = yFt(streetFt + L.lotAboveStreetFt);
  const deep = yFt(-2);
  const fill = yFt(streetFt - 1.4);
  const landX: [number, number] = [L.wallX1, L.lotX1];

  return (
    <group>
      {/* Plinth */}
      <Block
        x={[L.bayX0 - 2, L.lotX1 + 2]}
        y={[base - 3, base]}
        z={[L.z0 - 2, L.z1 + 2]}
        color={COLORS.base}
        edges={0.55}
        emissive={COLORS.rim}
        emissiveIntensity={0.04}
      />

      {/* Seabed */}
      <Block x={[L.bayX0, L.wallX0]} y={[base, yFt(L.bayFloorFt) - 1]} color={COLORS.soilDeep} edges={0.18} />
      <Block x={[L.bayX0, L.wallX0]} y={[yFt(L.bayFloorFt) - 1, yFt(L.bayFloorFt)]} color={COLORS.sandTop} />

      {/* Land strata */}
      <Block x={landX} y={[base, deep]} color={COLORS.soilDeep} edges={0.18} />
      <Block x={landX} y={[deep, fill]} color={COLORS.soil} />
      <Block x={[L.wallX1, L.walkX1]} y={[fill, walk - 0.5]} color={COLORS.fill} />
      <Block x={[L.walkX1, L.streetX1]} y={[fill, street - 0.6]} color={COLORS.fill} />
      <Block x={[L.streetX1, L.lotX1]} y={[fill, lot - 0.8]} color={COLORS.soil} />

      {/* Surfaces */}
      <Block x={[L.wallX1, L.walkX1]} y={[walk - 0.5, walk]} color={COLORS.sidewalk} edges={0.3} roughness={0.8} />
      <Block x={[L.walkX1, L.streetX1]} y={[street - 0.6, street]} color={COLORS.asphalt} edges={0.3} />
      <Block x={[L.streetX1, L.streetX1 + 1.2]} y={[street, walk]} color={COLORS.sidewalk} />
      <Block x={[L.streetX1, L.lotX1]} y={[lot - 0.8, lot]} color={COLORS.lawn} edges={0.3} />

      {/* Lane dashes */}
      {[-14, -6, 2, 10].map((z) => (
        <Block
          key={z}
          x={[19.6, 20.4]}
          y={[street, street + 0.04]}
          z={[z, z + 4]}
          color="#e9e6f5"
          emissive="#e9e6f5"
          emissiveIntensity={0.25}
          receiveShadow={false}
        />
      ))}
    </group>
  );
}

/** A dark, wet mirror floor far below the floating diorama. */
export function ReflectiveFloor() {
  const small = useThree((s) => s.size.width < 640);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, FLOOR_Y + ROOT_OFFSET[1], 0]}>
      <planeGeometry args={[900, 900]} />
      <MeshReflectorMaterial
        resolution={small ? 256 : 512}
        blur={[400, 120]}
        mixBlur={1}
        mixStrength={2.2}
        mirror={0.7}
        depthScale={0.8}
        minDepthThreshold={0.3}
        maxDepthThreshold={1.4}
        color="#050508"
        metalness={0.6}
        roughness={0.9}
      />
    </mesh>
  );
}
