import * as THREE from "three";
import { WORLD, groundY, mulberry32, smoothstep } from "./constants.js";

function buildTerrainStrip(minX, maxX, minZ, maxZ, segX, segZ) {
  const geo = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  geo.translate(cx, 0, cz);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, groundY(x, z));
  }
  geo.computeVertexNormals();
  return geo;
}

const CAUSTIC_VERT = /* glsl */ `
  varying vec2 vWorldXZ;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldXZ = wp.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CAUSTIC_FRAG = /* glsl */ `
  varying vec2 vWorldXZ;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uReveal;

  float causticPattern(vec2 uv, float t) {
    vec2 p = uv * 0.42;
    float a = sin(p.x * 2.1 + t * 1.1 + cos(p.y * 1.9 - t * 0.8));
    float b = sin(p.y * 2.3 - t * 0.9 + cos(p.x * 1.7 + t * 1.2));
    return pow(clamp(0.5 + 0.5 * (a * b), 0.0, 1.0), 3.2);
  }

  void main() {
    float edgeFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
    float endFade = smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
    float c1 = causticPattern(vWorldXZ, uTime);
    float c2 = causticPattern(vWorldXZ * 1.45 + vec2(4.2, -2.7), -uTime * 0.85);
    float shimmer = (c1 + c2) * 0.55;
    float centerWarmth = exp(-(vWorldXZ.x * vWorldXZ.x) / 55.0);
    vec3 col = mix(vec3(0.45, 0.90, 0.84), vec3(1.0, 0.84, 0.52), centerWarmth * 0.65);
    float alpha = shimmer * edgeFade * endFade * uReveal * 0.42;
    gl_FragColor = vec4(col, alpha);
  }
`;

export function createTerrainAndRocks(tex) {
  const group = new THREE.Group();

  // 1. Three seamlessly stitched terrain zones sharing exact boundary groundY(x, z)
  const sandMat = new THREE.MeshStandardMaterial({
    map: tex.sandMap,
    roughnessMap: tex.sandRoughness,
    bumpMap: tex.sandBump,
    bumpScale: 0.24,
    roughness: 0.92,
    metalness: 0.02,
  });

  const wetBasaltMat = new THREE.MeshPhysicalMaterial({
    map: tex.rockMap,
    roughnessMap: tex.rockRoughness,
    bumpMap: tex.rockBump,
    bumpScale: 0.22,
    roughness: 0.86,
    metalness: 0.03,
    clearcoat: 0.16,
    clearcoatRoughness: 0.45,
    envMapIntensity: 0.35,
  });

  const westDunesGeo = buildTerrainStrip(WORLD.terrainMinX, WORLD.terrainMaxX, WORLD.terrainMinZ, -18, 96, 68);
  const westDunes = new THREE.Mesh(westDunesGeo, sandMat);
  westDunes.receiveShadow = true;
  westDunes.castShadow = false;
  group.add(westDunes);

  const seabedGeo = buildTerrainStrip(WORLD.terrainMinX, WORLD.terrainMaxX, -18, 162, 110, 128);
  const seabedMesh = new THREE.Mesh(seabedGeo, wetBasaltMat);
  seabedMesh.receiveShadow = true;
  group.add(seabedMesh);

  const eastCliffGeo = buildTerrainStrip(WORLD.terrainMinX, WORLD.terrainMaxX, 162, WORLD.terrainMaxZ, 80, 48);
  const eastCliff = new THREE.Mesh(eastCliffGeo, sandMat);
  eastCliff.receiveShadow = true;
  group.add(eastCliff);

  // 2. Sculpted coastal crags & seabed rock outcrops (InstancedMesh)
  const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
  // Subtle deterministic facet roughening on prototype rock
  const rPos = rockGeo.attributes.position;
  const rRng = mulberry32(909);
  for (let i = 0; i < rPos.count; i++) {
    const f = 0.82 + 0.36 * rRng();
    rPos.setXYZ(i, rPos.getX(i) * f, rPos.getY(i) * (0.65 + 0.35 * f), rPos.getZ(i) * f);
  }
  rockGeo.computeVertexNormals();

  const rockMat = new THREE.MeshPhysicalMaterial({
    map: tex.rockMap,
    roughnessMap: tex.rockRoughness,
    bumpMap: tex.rockBump,
    bumpScale: 0.25,
    color: 0x625a50,
    roughness: 0.65,
    clearcoat: 0.65,
    clearcoatRoughness: 0.22,
  });

  const rockCount = 260;
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const rng = mulberry32(2026);
  let placed = 0;

  for (let i = 0; i < rockCount * 3 && placed < rockCount; i++) {
    let rx = (rng() * 2 - 1) * 58;
    let rz = -30 + rng() * 215;

    // Bias denser rock crags along western/eastern shorelines and flanking edges of seabed canyon
    if (placed < 70) {
      // Western shore boulders (keep clear around Musa hero spot |x|<2.4, -4<z<2)
      rz = -8 + rng() * 14;
      rx = (rng() < 0.5 ? -1 : 1) * (3.2 + rng() * 28);
    } else if (placed < 210) {
      // Seabed corridor flanking outcrops (keep central walking/chariot lane |x| < 7.2 clear!)
      rz = 6 + rng() * 146;
      rx = (rng() < 0.5 ? -1 : 1) * (7.2 + rng() * 7.2);
    } else {
      // Eastern shore boulders
      rz = 152 + rng() * 24;
      rx = (rng() < 0.5 ? -1 : 1) * (4.5 + rng() * 28);
    }

    const sx = 0.45 + rng() * 1.45;
    const sy = 0.30 + rng() * 0.95;
    const sz = 0.45 + rng() * 1.40;
    const gy = groundY(rx, rz);

    dummy.position.set(rx, gy + sy * 0.12 - 0.14, rz);
    dummy.rotation.set((rng() - 0.5) * 0.35, rng() * Math.PI * 2, (rng() - 0.5) * 0.35);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(placed, dummy.matrix);
    placed++;
  }
  rockInst.count = placed;
  rockInst.instanceMatrix.needsUpdate = true;
  group.add(rockInst);

  // 3. Wet Seabed Caustic Shimmer Ribbon (+0.025m above groundY to avoid Z-fighting)
  const causticUniforms = {
    uTime: { value: 0 },
    uReveal: { value: 0 },
  };
  const causticGeo = new THREE.PlaneGeometry(24, 152, 24, 96);
  causticGeo.rotateX(-Math.PI / 2);
  causticGeo.translate(0, 0, 78);
  const cPos = causticGeo.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    const x = cPos.getX(i);
    const z = cPos.getZ(i);
    cPos.setY(i, groundY(x, z) + 0.03);
  }
  const causticMat = new THREE.ShaderMaterial({
    vertexShader: CAUSTIC_VERT,
    fragmentShader: CAUSTIC_FRAG,
    uniforms: causticUniforms,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    blending: THREE.AdditiveBlending,
  });
  const causticMesh = new THREE.Mesh(causticGeo, causticMat);
  causticMesh.visible = false;
  group.add(causticMesh);

  function updateTerrain(t, corridorReveal) {
    causticUniforms.uTime.value = t;
    causticUniforms.uReveal.value = smoothstep(0.08, 0.65, corridorReveal);
    causticMesh.visible = causticUniforms.uReveal.value > 0.01;
  }

  return { group, updateTerrain };
}
