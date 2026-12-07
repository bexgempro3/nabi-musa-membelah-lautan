import * as THREE from "three";
import { WORLD, clamp, groundY, mulberry32, smoothstep } from "./constants.js";

const OCEAN_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  varying float vWaveH;
  varying float vTrenchMask;
  varying float vFoamBias;

  uniform float uTime;
  uniform float uWaveAmp;
  uniform float uCorridorHalfW;
  uniform float uPartFrontZ;
  uniform float uCollapseMix;
  uniform float uShockRadius;
  uniform float uShockAmp;

  float gerstner(vec2 xz, float t) {
    float w1 = sin(xz.x * 0.14 + xz.y * 0.22 - t * 2.1) * 0.48;
    float w2 = cos(xz.x * 0.27 - xz.y * 0.18 + t * 2.6) * 0.28;
    float w3 = sin(xz.x * 0.55 + xz.y * 0.48 - t * 3.4) * 0.14;
    float w4 = cos(xz.y * 0.95 - t * 4.1) * 0.08;
    return w1 + w2 + w3 + w4;
  }

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float rawW = gerstner(wp.xz, uTime) * uWaveAmp;

    // Shore surf swell rising near z = 0..8 when sea is unbroken
    float shoreBump = exp(-pow(max(0.0, wp.z) / 7.5, 2.0)) * 0.38 * uWaveAmp;
    float y = rawW + shoreBump;

    // Shockwave ring radiating from (0, 0) on staff strike
    float distOrigin = length(wp.xz);
    float shockBand = exp(-pow((distOrigin - uShockRadius) / 4.2, 2.0)) * uShockAmp;
    y += shockBand * 1.4;

    // Depress central corridor smoothly below seabed groundY as parting sweeps toward +Z
    float frontFactor = smoothstep(wp.z - 8.0, wp.z + 10.0, uPartFrontZ);
    float openW = uCorridorHalfW * frontFactor * (1.0 - smoothstep(0.32, 0.78, uCollapseMix));
    float corridorIn = 1.0 - smoothstep(max(0.01, openW - 1.5), openW + 3.2, abs(wp.x));
    float zBounds = smoothstep(-2.5, 3.0, wp.z) * (1.0 - smoothstep(154.0, 162.0, wp.z));
    float trench = corridorIn * zBounds * step(0.1, openW);

    // Push corridor sea surface cleanly under seabed (-4.8m) while raising edges slightly
    y = mix(y, -4.8, trench);

    // Extra collapse surge mound in center during S6
    float clashPeak = sin(clamp(uCollapseMix, 0.0, 1.0) * 3.14159265);
    float clashZone = exp(-(wp.x * wp.x) / 110.0) * zBounds;
    y += clashPeak * clashZone * 4.5;

    wp.y = y;
    vWorldPos = wp.xyz;
    vWaveH = rawW;
    vTrenchMask = trench;
    vFoamBias = shockBand + clashPeak * clashZone * 1.2 + shoreBump * 1.4;

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAG = /* glsl */ `
  varying vec3 vWorldPos;
  varying float vWaveH;
  varying float vTrenchMask;
  varying float vFoamBias;

  uniform float uTime;
  uniform float uDawnMix;
  uniform float uPartBeam;
  uniform vec3 uCamPos;
  uniform float uShockRadius;
  uniform float uShockAmp;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    if (vTrenchMask > 0.92) discard;

    vec3 viewDir = normalize(uCamPos - vWorldPos);
    // Approximate animated ripple normal
    float nx = cos(vWorldPos.x * 0.45 + vWorldPos.z * 0.28 - uTime * 2.4) * 0.24
             + (noise(vWorldPos.xz * 0.9 + uTime * 0.7) - 0.5) * 0.26;
    float nz = sin(vWorldPos.z * 0.42 - vWorldPos.x * 0.22 + uTime * 2.2) * 0.24
             + (noise(vWorldPos.xz * 1.1 - uTime * 0.6) - 0.5) * 0.26;
    vec3 N = normalize(vec3(-nx, 1.0, -nz));

    float fresnel = pow(1.0 - max(0.0, dot(N, viewDir)), 3.8);

    vec3 deepCol = mix(vec3(0.025, 0.11, 0.16), vec3(0.04, 0.22, 0.28), uDawnMix);
    vec3 crestCol = mix(vec3(0.07, 0.36, 0.41), vec3(0.14, 0.52, 0.56), uDawnMix);
    vec3 skyRefl = mix(vec3(0.14, 0.28, 0.36), vec3(0.75, 0.56, 0.38), uDawnMix);

    vec3 col = mix(deepCol, crestCol, smoothstep(-0.35, 0.55, vWaveH));
    col = mix(col, skyRefl, clamp(fresnel * 0.85, 0.0, 0.88));

    // Dawn sun specular path across water
    vec3 sunDir = normalize(vec3(0.05, mix(0.14, 0.24, uDawnMix), 1.0));
    vec3 halfV = normalize(sunDir + viewDir);
    float spec = pow(max(0.0, dot(N, halfV)), mix(72.0, 46.0, uDawnMix));
    col += vec3(1.15, 0.82, 0.42) * spec * (0.35 + 1.45 * uDawnMix + 0.6 * uPartBeam);

    // Storm & shore foam streaks
    float foamNoise = noise(vWorldPos.xz * 0.85 + vec2(uTime * 0.45, -uTime * 0.35));
    float crestFoam = smoothstep(0.32, 0.76, vWaveH + foamNoise * 0.45);
    float shoreSurf = exp(-pow(max(0.0, vWorldPos.z) / 4.2, 2.0)) * smoothstep(0.35, 0.75, foamNoise + 0.22);
    float foam = clamp(crestFoam * 0.55 + shoreSurf * 0.85 + vFoamBias * 0.75, 0.0, 1.0);
    vec3 foamCol = mix(vec3(0.68, 0.88, 0.86), vec3(0.95, 0.96, 0.93), uDawnMix * 0.5 + 0.3);
    col = mix(col, foamCol, foam * 0.75);

    // Golden shockwave ring glow
    float distOrigin = length(vWorldPos.xz);
    float ring = exp(-pow((distOrigin - uShockRadius) / 3.0, 2.0)) * uShockAmp;
    col += vec3(1.35, 0.98, 0.45) * ring * 1.1;

    // Distance fog blend matching scene FogExp2
    float distCam = length(uCamPos - vWorldPos);
    float fogF = 1.0 - exp(-pow(distCam * 0.0046, 2.0));
    vec3 fogCol = mix(vec3(0.06, 0.13, 0.19), vec3(0.38, 0.30, 0.24), uDawnMix);
    col = mix(col, fogCol, clamp(fogF, 0.0, 0.92));

    gl_FragColor = vec4(col, 1.0);
  }
`;

const WALL_VERT = /* glsl */ `
  attribute float aProfileV;
  attribute float aSide;

  varying float vProfileV;
  varying float vSide;
  varying vec3 vWorldPos;
  varying vec3 vNormalW;

  uniform float uTime;
  uniform float uCorridorHalfW;
  uniform float uWallRise;
  uniform float uPartFrontZ;
  uniform float uCollapseMix;

  void main() {
    vProfileV = aProfileV;
    vSide = aSide;

    vec3 pos = position;
    float z = pos.z;

    // Wavefront sweep along Z from western shore (z=0) to eastern shore (z=156)
    float localRise = smoothstep(z - 14.0, z + 6.0, uPartFrontZ) * uWallRise;
    // Taper gently at western & eastern shore contacts so walls emerge naturally from coastline
    float endTaper = smoothstep(-2.0, 12.0, z) * (1.0 - smoothstep(144.0, 158.0, z));
    float rise = localRise * (0.28 + 0.72 * endTaper);

    // Base profile cross-section in local (offsetOutward, heightY)
    // aProfileV 0..0.58: inner towering vertical canyon wall (0m -> 44m)
    // aProfileV 0.58..1.0: rolling crown curling outward and sloping back into outer sea
    float v = aProfileV;
    float innerH = smoothstep(0.0, 0.58, v);
    float outerDrop = smoothstep(0.58, 1.0, v);

    float wallH = (innerH * (1.0 - outerDrop * 0.96)) * 44.0 * rise - 3.6 * (1.0 - rise);

    // Inner canyon face bows subtly outward mid-wall then curls back near top crest
    float innerBelly = sin(clamp(v / 0.58, 0.0, 1.0) * 3.14159265) * 3.8;
    float topOverhang = smoothstep(0.40, 0.58, v) * (1.0 - smoothstep(0.58, 0.74, v)) * 2.4;
    float outerSlopeX = outerDrop * outerDrop * 26.0;
    float xDist = uCorridorHalfW + innerBelly - topOverhang + outerSlopeX;

    // Animated swirling liquid displacement along wall face
    float swirl1 = sin(z * 0.14 - uTime * 2.3 + v * 9.0) * 0.85;
    float swirl2 = cos(z * 0.31 + uTime * 3.1 - v * 15.0) * 0.42;
    float crestBillow = smoothstep(0.45, 0.68, v) * sin(z * 0.22 - uTime * 2.8) * 1.15;
    xDist += (swirl1 + swirl2) * smoothstep(0.06, 0.55, v) * rise;
    wallH += crestBillow * rise;

    // Dramatic collapse (S6): walls lean inward over corridor and crash down together
    float leanIn = smoothstep(0.0, 0.45, uCollapseMix);
    float crashDown = smoothstep(0.40, 1.0, uCollapseMix);
    float topFactor = smoothstep(0.12, 0.65, v);
    xDist -= leanIn * topFactor * (uCorridorHalfW + 3.0);
    xDist = max(0.2, xDist) * (1.0 - crashDown * 0.45 * (1.0 - outerDrop));
    wallH *= (1.0 - crashDown * 0.92);

    pos.x = aSide * xDist;
    pos.y = max(-3.6, wallH);

    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;

    // Analytic inward-facing normal approximation perturbed by fluid swirl
    vec3 approxN = normalize(vec3(-aSide * (1.0 - outerDrop * 1.35), 0.35 + outerDrop * 0.85, swirl2 * 0.35));
    vNormalW = normalize((modelMatrix * vec4(approxN, 0.0)).xyz);

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WALL_FRAG = /* glsl */ `
  varying float vProfileV;
  varying float vSide;
  varying vec3 vWorldPos;
  varying vec3 vNormalW;

  uniform float uTime;
  uniform float uDawnMix;
  uniform float uPartBeam;
  uniform float uCollapseMix;
  uniform vec3 uCamPos;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 N = normalize(vNormalW);
    float heightNorm = clamp(vWorldPos.y / 44.0, 0.0, 1.0);

    // Upward & diagonal churning current striations
    vec2 flowUV = vec2(vWorldPos.z * 0.16, vProfileV * 8.5 - uTime * 1.35);
    float streak1 = noise(flowUV * vec2(1.4, 2.8));
    float streak2 = noise(flowUV * vec2(3.2, 5.5) + vec2(3.7, -uTime * 0.8));
    float currents = smoothstep(0.38, 0.82, streak1 * 0.6 + streak2 * 0.4);

    // Depth-based ocean color absorption: dark abyssal base -> glowing jade-teal body -> backlit crest
    vec3 abyssal = vec3(0.025, 0.14, 0.19);
    vec3 jadeMid = vec3(0.06, 0.39, 0.45);
    vec3 sunlitCrest = vec3(0.28, 0.78, 0.75);

    vec3 baseCol = mix(abyssal, jadeMid, smoothstep(0.04, 0.55, heightNorm));
    baseCol = mix(baseCol, sunlitCrest, smoothstep(0.55, 0.95, heightNorm));

    // Internal caustic ribs & backlit translucency from eastern dawn shaft
    float backLight = pow(max(0.0, dot(V, normalize(vec3(0.0, -0.15, -1.0)))), 2.0);
    float sss = pow(heightNorm, 1.3) * (0.35 + 0.65 * uPartBeam + 0.45 * uDawnMix);
    baseCol += vec3(0.18, 0.72, 0.68) * currents * (0.28 + 0.45 * sss);
    baseCol += vec3(0.95, 0.78, 0.44) * sss * (0.14 + 0.25 * backLight);

    // Specular rim & Fresnel sheen on churning facets
    float fresnel = pow(1.0 - abs(dot(N, V)), 2.8);
    baseCol += mix(vec3(0.35, 0.75, 0.80), vec3(1.0, 0.84, 0.56), uDawnMix * 0.6 + uPartBeam * 0.4) * fresnel * 0.45;

    // Frothy foam at seabed contact toe, overhanging crest curl, and during collapse crash
    float baseFoam = smoothstep(0.11, 0.01, vProfileV) * smoothstep(0.25, 0.75, streak2);
    float crestBand = exp(-pow((vProfileV - 0.58) / 0.11, 2.0));
    float crestFoam = crestBand * smoothstep(0.22, 0.72, streak1 + 0.15);
    float collapseFoam = smoothstep(0.25, 0.85, uCollapseMix) * smoothstep(0.2, 0.8, streak1 + 0.2);

    float foam = clamp(baseFoam * 0.9 + crestFoam * 1.1 + currents * 0.25 + collapseFoam, 0.0, 1.0);
    vec3 foamCol = mix(vec3(0.74, 0.94, 0.92), vec3(1.05, 1.02, 0.96), crestBand * 0.6 + uCollapseMix * 0.4);
    vec3 col = mix(baseCol, foamCol, foam * 0.86);

    // Distance fog matching scene FogExp2
    float distCam = length(uCamPos - vWorldPos);
    float fogF = 1.0 - exp(-pow(distCam * 0.0046, 2.0));
    vec3 fogCol = mix(vec3(0.06, 0.13, 0.19), vec3(0.38, 0.30, 0.24), uDawnMix);
    col = mix(col, fogCol, clamp(fogF, 0.0, 0.90));

    gl_FragColor = vec4(col, 1.0);
  }
`;

function buildSingleWallGeometry(sideSign) {
  const nz = 128;
  const nv = 32;
  const vertCount = (nz + 1) * (nv + 1);
  const positions = new Float32Array(vertCount * 3);
  const profileV = new Float32Array(vertCount);
  const sideAttr = new Float32Array(vertCount);
  const indices = [];

  for (let iz = 0; iz <= nz; iz++) {
    const tz = iz / nz;
    const z = -2 + tz * 160;
    for (let iv = 0; iv <= nv; iv++) {
      const v = iv / nv;
      const idx = iz * (nv + 1) + iv;
      positions[idx * 3] = sideSign * 14.0;
      positions[idx * 3 + 1] = v * 44.0;
      positions[idx * 3 + 2] = z;
      profileV[idx] = v;
      sideAttr[idx] = sideSign;
    }
  }

  for (let iz = 0; iz < nz; iz++) {
    for (let iv = 0; iv < nv; iv++) {
      const a = iz * (nv + 1) + iv;
      const b = (iz + 1) * (nv + 1) + iv;
      const c = (iz + 1) * (nv + 1) + (iv + 1);
      const d = iz * (nv + 1) + (iv + 1);
      if (sideSign > 0) {
        indices.push(a, d, b, b, d, c);
      } else {
        indices.push(a, b, d, b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aProfileV", new THREE.BufferAttribute(profileV, 1));
  geo.setAttribute("aSide", new THREE.BufferAttribute(sideAttr, 1));
  geo.setIndex(indices);
  // Wide bounding sphere so frustum culling never clips animated walls
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(sideSign * 22, 20, 78), 160);
  return geo;
}

export function createOceanSystem(tex) {
  const group = new THREE.Group();

  const oceanUniforms = {
    uTime: { value: 0 },
    uWaveAmp: { value: 0.85 },
    uCorridorHalfW: { value: 0 },
    uPartFrontZ: { value: -10 },
    uCollapseMix: { value: 0 },
    uShockRadius: { value: 0 },
    uShockAmp: { value: 0 },
    uDawnMix: { value: 0 },
    uPartBeam: { value: 0 },
    uCamPos: { value: new THREE.Vector3() },
  };

  const seaGeo = new THREE.PlaneGeometry(240, 166, 128, 136);
  seaGeo.rotateX(-Math.PI / 2);
  seaGeo.translate(0, 0, 80);
  const seaMat = new THREE.ShaderMaterial({
    vertexShader: OCEAN_VERT,
    fragmentShader: OCEAN_FRAG,
    uniforms: oceanUniforms,
  });
  const seaMesh = new THREE.Mesh(seaGeo, seaMat);
  seaMesh.frustumCulled = false;
  group.add(seaMesh);

  // Twin monumental walls
  const wallUniforms = {
    uTime: { value: 0 },
    uCorridorHalfW: { value: WORLD.corridorMaxHalfW },
    uWallRise: { value: 0 },
    uPartFrontZ: { value: -10 },
    uCollapseMix: { value: 0 },
    uDawnMix: { value: 0 },
    uPartBeam: { value: 0 },
    uCamPos: { value: new THREE.Vector3() },
  };
  const wallMat = new THREE.ShaderMaterial({
    vertexShader: WALL_VERT,
    fragmentShader: WALL_FRAG,
    uniforms: wallUniforms,
    side: THREE.DoubleSide,
  });

  const leftWall = new THREE.Mesh(buildSingleWallGeometry(-1), wallMat);
  const rightWall = new THREE.Mesh(buildSingleWallGeometry(1), wallMat);
  leftWall.frustumCulled = false;
  rightWall.frustumCulled = false;
  group.add(leftWall, rightWall);

  // Instanced sea spray & collapse foam mist particles
  const mistCount = 460;
  const mistGeo = new THREE.PlaneGeometry(1, 1);
  const mistMat = new THREE.MeshBasicMaterial({
    map: tex.spraySprite,
    color: 0xdff7f4,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const mistInst = new THREE.InstancedMesh(mistGeo, mistMat, mistCount);
  mistInst.frustumCulled = false;
  group.add(mistInst);

  const rng = mulberry32(4409);
  const mistSeeds = Array.from({ length: mistCount }, (_, i) => ({
    side: i % 2 === 0 ? -1 : 1,
    zFrac: rng(),
    phase: rng() * 10.0,
    speed: 0.45 + rng() * 0.75,
    scaleBase: 2.2 + rng() * 4.4,
    band: i < 120 ? "shore" : i < 360 ? "wall" : "crest",
  }));
  const dummy = new THREE.Object3D();

  function updateOcean(t, camera, state) {
    const {
      waveAmp,
      corridorHalfW,
      wallRise,
      partFrontZ,
      collapseMix,
      shockRadius,
      shockAmp,
      dawnMix,
      partBeam,
    } = state;

    oceanUniforms.uTime.value = t;
    oceanUniforms.uWaveAmp.value = waveAmp;
    oceanUniforms.uCorridorHalfW.value = corridorHalfW;
    oceanUniforms.uPartFrontZ.value = partFrontZ;
    oceanUniforms.uCollapseMix.value = collapseMix;
    oceanUniforms.uShockRadius.value = shockRadius;
    oceanUniforms.uShockAmp.value = shockAmp;
    oceanUniforms.uDawnMix.value = dawnMix;
    oceanUniforms.uPartBeam.value = partBeam;
    oceanUniforms.uCamPos.value.copy(camera.position);

    wallUniforms.uTime.value = t;
    wallUniforms.uCorridorHalfW.value = Math.max(3.5, corridorHalfW);
    wallUniforms.uWallRise.value = wallRise;
    wallUniforms.uPartFrontZ.value = partFrontZ;
    wallUniforms.uCollapseMix.value = collapseMix;
    wallUniforms.uDawnMix.value = dawnMix;
    wallUniforms.uPartBeam.value = partBeam;
    wallUniforms.uCamPos.value.copy(camera.position);

    const showWalls = wallRise > 0.01 && collapseMix < 0.98;
    leftWall.visible = showWalls;
    rightWall.visible = showWalls;

    // Update billowing spray & surf mist billboards facing camera
    const collapseBurst = Math.sin(clamp(collapseMix, 0, 1) * Math.PI);
    mistMat.opacity = clamp(0.24 + wallRise * 0.14 + collapseBurst * 0.34 - dawnMix * 0.12, 0.10, 0.65);

    for (let i = 0; i < mistCount; i++) {
      const s = mistSeeds[i];
      const life = (t * s.speed + s.phase) % 1.0;

      if (s.band === "shore") {
        // Breaking surf spray near western coast (S1-S3) or gentle eastern surf (S7)
        const active = 1.0 - smoothstep(0.15, 0.7, wallRise);
        const sx = (s.zFrac - 0.5) * 48;
        const sz = (dawnMix > 0.5 ? 156 : 1.5) + Math.sin(s.phase + t) * 2.5;
        const sy = Math.max(0.2, groundY(sx, sz)) + life * 2.2 * waveAmp;
        const sc = s.scaleBase * (0.55 + life * 0.9) * active * (0.4 + 0.6 * waveAmp);
        dummy.position.set(sx, sy, sz);
        dummy.scale.set(sc * 1.4, sc * 0.75, 1);
      } else if (showWalls) {
        const z = 4 + s.zFrac * 148;
        const localRise = smoothstep(z - 14, z + 6, partFrontZ) * wallRise;
        const inWallLean = smoothstep(0, 0.45, collapseMix) * (corridorHalfW + 1.5);
        const baseX = s.side * Math.max(0.5, corridorHalfW - inWallLean * 0.85 + Math.sin(s.phase) * 2.0);
        const h =
          s.band === "crest"
            ? (34 + life * 14) * localRise * (1 - smoothstep(0.4, 1.0, collapseMix) * 0.85)
            : (groundY(baseX, z) + 1.2 + life * 16) * localRise;
        const sc = s.scaleBase * (0.8 + life * 1.4 + collapseBurst * 2.2) * localRise;
        dummy.position.set(baseX + s.side * (life * 2.2 * (1 - collapseBurst)), h, z);
        dummy.scale.set(sc * 1.3, sc, 1);
      } else if (collapseBurst > 0.05) {
        const z = 12 + s.zFrac * 130;
        const sc = s.scaleBase * (1.8 + collapseBurst * 3.8);
        dummy.position.set((s.zFrac - 0.5) * 18, 2 + life * 24 * collapseBurst, z);
        dummy.scale.set(sc * 1.5, sc * 1.2, 1);
      } else {
        dummy.position.set(0, -50, 0);
        dummy.scale.set(0.001, 0.001, 0.001);
      }

      dummy.quaternion.copy(camera.quaternion);
      dummy.updateMatrix();
      mistInst.setMatrixAt(i, dummy.matrix);
    }
    mistInst.instanceMatrix.needsUpdate = true;
  }

  return { group, updateOcean };
}
