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

    float shoreBump = exp(-pow(max(0.0, wp.z - 0.5) / 6.5, 2.0)) * 0.42 * uWaveAmp;
    float y = rawW + shoreBump;

    float distOrigin = length(wp.xz);
    float shockBand = exp(-pow((distOrigin - uShockRadius) / 4.2, 2.0)) * uShockAmp;
    y += shockBand * 1.4;

    float frontFactor = smoothstep(wp.z - 8.0, wp.z + 10.0, uPartFrontZ);
    float openW = uCorridorHalfW * frontFactor * (1.0 - smoothstep(0.32, 0.78, uCollapseMix));
    float corridorIn = 1.0 - smoothstep(max(0.01, openW - 1.5), openW + 3.2, abs(wp.x));
    float zBounds = smoothstep(-0.5, 3.5, wp.z) * (1.0 - smoothstep(154.0, 161.0, wp.z));
    float trench = corridorIn * zBounds * step(0.1, openW);

    y = mix(y, -4.8, trench);

    float clashPeak = sin(clamp(uCollapseMix, 0.0, 1.0) * 3.14159265);
    float clashZone = exp(-(wp.x * wp.x) / 110.0) * zBounds;
    y += clashPeak * clashZone * 4.5;

    wp.y = y;
    vWorldPos = wp.xyz;
    vWaveH = rawW;
    vTrenchMask = trench;
    vFoamBias = shockBand + clashPeak * clashZone * 1.2 + shoreBump * 0.72;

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
    float nx = cos(vWorldPos.x * 0.45 + vWorldPos.z * 0.28 - uTime * 2.4) * 0.26
             + (noise(vWorldPos.xz * 0.9 + uTime * 0.7) - 0.5) * 0.28;
    float nz = sin(vWorldPos.z * 0.42 - vWorldPos.x * 0.22 + uTime * 2.2) * 0.26
             + (noise(vWorldPos.xz * 1.1 - uTime * 0.6) - 0.5) * 0.28;
    vec3 N = normalize(vec3(-nx, 1.0, -nz));

    float fresnel = pow(1.0 - max(0.0, dot(N, viewDir)), 4.2);

    vec3 deepCol = mix(vec3(0.010, 0.048, 0.080), vec3(0.028, 0.14, 0.18), uDawnMix);
    vec3 crestCol = mix(vec3(0.032, 0.17, 0.22), vec3(0.09, 0.36, 0.40), uDawnMix);
    vec3 skyRefl = mix(vec3(0.04, 0.10, 0.15), vec3(0.68, 0.48, 0.30), uDawnMix);

    vec3 col = mix(deepCol, crestCol, smoothstep(-0.30, 0.52, vWaveH));
    col = mix(col, skyRefl, clamp(fresnel * 0.58, 0.0, 0.60));

    vec3 sunDir = normalize(vec3(0.05, mix(0.14, 0.24, uDawnMix), 1.0));
    vec3 halfV = normalize(sunDir + viewDir);
    float spec = pow(max(0.0, dot(N, halfV)), mix(84.0, 48.0, uDawnMix));
    col += vec3(1.05, 0.74, 0.36) * spec * (0.06 + 1.25 * uDawnMix + 0.5 * uPartBeam);

    float foamNoise = noise(vWorldPos.xz * 1.25 + vec2(uTime * 0.45, -uTime * 0.35));
    float crestFoam = smoothstep(0.58, 0.90, vWaveH + foamNoise * 0.32);
    float shoreSurf = exp(-pow(max(0.0, vWorldPos.z - 0.5) / 2.8, 2.0)) * smoothstep(0.42, 0.78, foamNoise + 0.12);
    float foam = clamp(crestFoam * 0.48 + shoreSurf * 0.80 + vFoamBias * 0.55, 0.0, 1.0);
    vec3 foamCol = mix(vec3(0.48, 0.72, 0.74), vec3(0.92, 0.94, 0.90), uDawnMix * 0.6 + 0.2);
    col = mix(col, foamCol, foam * 0.60);

    float distOrigin = length(vWorldPos.xz);
    float ring = exp(-pow((distOrigin - uShockRadius) / 3.0, 2.0)) * uShockAmp;
    col += vec3(1.35, 0.96, 0.42) * ring * 1.15;

    float distCam = length(uCamPos - vWorldPos);
    float fogF = 1.0 - exp(-pow(distCam * 0.0044, 2.0));
    vec3 fogCol = mix(vec3(0.025, 0.058, 0.095), vec3(0.32, 0.25, 0.20), uDawnMix);
    col = mix(col, fogCol, clamp(fogF, 0.0, 0.88));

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

    float localRise = smoothstep(z - 14.0, z + 6.0, uPartFrontZ) * uWallRise;
    float endTaper = smoothstep(-1.0, 12.0, z) * (1.0 - smoothstep(144.0, 158.0, z));
    float rise = localRise * (0.28 + 0.72 * endTaper);

    float v = aProfileV;
    float innerH = smoothstep(0.0, 0.58, v);
    float outerDrop = smoothstep(0.58, 1.0, v);

    // Anchor bottom toe (v=0) at -3.6m BELOW deepest seabed (-2.8m) so zero wall ever floats!
    float baseFloorY = -3.6;
    float crestY = 44.0 * rise;
    float rawH = mix(baseFloorY, crestY, innerH);
    float wallH = mix(rawH, -1.2, outerDrop * 0.96);

    float innerBelly = sin(clamp(v / 0.58, 0.0, 1.0) * 3.14159265) * 3.2;
    float topOverhang = smoothstep(0.40, 0.58, v) * (1.0 - smoothstep(0.58, 0.74, v)) * 2.5;
    float outerSlopeX = outerDrop * outerDrop * 26.0;
    float xDist = uCorridorHalfW + innerBelly - topOverhang + outerSlopeX;

    float swirl1 = sin(z * 0.16 - uTime * 2.3 + v * 9.0) * 0.78;
    float swirl2 = cos(z * 0.34 + uTime * 3.1 - v * 15.0) * 0.38;
    float crestBillow = smoothstep(0.45, 0.68, v) * sin(z * 0.24 - uTime * 2.8) * 1.1;
    xDist += (swirl1 + swirl2) * smoothstep(0.06, 0.55, v) * rise;
    wallH += crestBillow * rise;

    float leanIn = smoothstep(0.0, 0.45, uCollapseMix);
    float crashDown = smoothstep(0.40, 1.0, uCollapseMix);
    float topFactor = smoothstep(0.10, 0.65, v);
    xDist -= leanIn * topFactor * (uCorridorHalfW + 3.0);
    xDist = max(0.2, xDist) * (1.0 - crashDown * 0.45 * (1.0 - outerDrop));
    wallH = mix(wallH, -1.2, crashDown * 0.90);

    pos.x = aSide * xDist;
    pos.y = max(-3.8, wallH);

    vec4 wp = modelMatrix * vec4(pos, 1.0);
    vWorldPos = wp.xyz;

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

  float streamFbm(vec2 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * vec2(2.15, 1.85) + vec2(7.3, -11.9);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 N = normalize(vNormalW);
    float heightNorm = clamp((vWorldPos.y + 2.8) / 46.8, 0.0, 1.0);

    // Fine anisotropic streaming water cascades & rippling vertical currents
    vec2 flowUV = vec2(vWorldPos.z * 0.42, vProfileV * 18.0 - uTime * 1.75);
    float streakFine = streamFbm(flowUV);
    float streakRibbon = noise(vec2(vWorldPos.z * 1.15 + streakFine * 1.4, vProfileV * 7.5 - uTime * 2.1));
    float currents = smoothstep(0.46, 0.82, streakFine * 0.62 + streakRibbon * 0.38);

    // Rich dark midnight-teal base -> saturated emerald-jade body -> sunlit aqua upper curl
    vec3 abyssal = vec3(0.009, 0.055, 0.082);
    vec3 jadeMid = vec3(0.025, 0.19, 0.25);
    vec3 sunlitCrest = vec3(0.11, 0.46, 0.49);

    vec3 baseCol = mix(abyssal, jadeMid, smoothstep(0.04, 0.56, heightNorm));
    baseCol = mix(baseCol, sunlitCrest, smoothstep(0.62, 0.96, heightNorm));

    // Translucent caustic filaments & subtle warm eastern backlight near top rim
    float backLight = pow(max(0.0, dot(V, normalize(vec3(0.0, -0.12, -1.0)))), 2.4);
    float sss = pow(heightNorm, 1.6) * (0.24 + 0.48 * uPartBeam + 0.32 * uDawnMix);
    baseCol += vec3(0.08, 0.45, 0.48) * currents * (0.30 + 0.50 * sss);
    baseCol += vec3(0.86, 0.62, 0.28) * sss * (0.06 + 0.20 * backLight);

    float fresnel = pow(1.0 - abs(dot(N, V)), 3.4);
    baseCol += mix(vec3(0.18, 0.52, 0.58), vec3(0.95, 0.72, 0.38), uDawnMix * 0.5 + uPartBeam * 0.3) * fresnel * 0.36;

    // Fine crisp foam only at seabed contact, crest curl, and turbulent collapse
    float baseFoam = smoothstep(0.075, 0.015, vProfileV) * smoothstep(0.42, 0.80, streakRibbon);
    float crestBand = exp(-pow((vProfileV - 0.58) / 0.065, 2.0));
    float crestFoam = crestBand * smoothstep(0.35, 0.78, streakFine + 0.12);
    float collapseFoam = smoothstep(0.28, 0.85, uCollapseMix) * smoothstep(0.24, 0.76, streakFine + 0.2);

    float foam = clamp(baseFoam * 0.82 + crestFoam * 0.95 + currents * 0.18 + collapseFoam, 0.0, 1.0);
    vec3 foamCol = mix(vec3(0.50, 0.80, 0.80), vec3(0.94, 0.95, 0.92), crestBand * 0.65 + uCollapseMix * 0.35);
    vec3 col = mix(baseCol, foamCol, foam * 0.76);

    float distCam = length(uCamPos - vWorldPos);
    float fogF = 1.0 - exp(-pow(distCam * 0.0032, 2.0));
    vec3 fogCol = mix(vec3(0.025, 0.058, 0.095), vec3(0.32, 0.25, 0.20), uDawnMix);
    col = mix(col, fogCol, clamp(fogF, 0.0, 0.76));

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
    const z = -1 + tz * 159;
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

  // Start ocean cleanly at z = 0.2 so waves lap against shore rock without cutting beach
  const seaGeo = new THREE.PlaneGeometry(240, 160, 128, 136);
  seaGeo.rotateX(-Math.PI / 2);
  seaGeo.translate(0, 0, 80.2);
  const seaMat = new THREE.ShaderMaterial({
    vertexShader: OCEAN_VERT,
    fragmentShader: OCEAN_FRAG,
    uniforms: oceanUniforms,
  });
  const seaMesh = new THREE.Mesh(seaGeo, seaMat);
  seaMesh.frustumCulled = false;
  group.add(seaMesh);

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

  const mistCount = 340;
  const mistGeo = new THREE.PlaneGeometry(1, 1);
  const mistMat = new THREE.MeshBasicMaterial({
    map: tex.spraySprite,
    color: 0xd4f3f0,
    transparent: true,
    opacity: 0.10,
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
    scaleBase: 1.4 + rng() * 2.4,
    band: i < 90 ? "shore" : i < 240 ? "wall" : "crest",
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

    const collapseBurst = Math.sin(clamp(collapseMix, 0, 1) * Math.PI);
    mistMat.opacity = clamp(0.08 + wallRise * 0.05 + collapseBurst * 0.42 - dawnMix * 0.04, 0.04, 0.54);

    for (let i = 0; i < mistCount; i++) {
      const s = mistSeeds[i];
      const life = (t * s.speed + s.phase) % 1.0;

      if (s.band === "shore") {
        const active = 1.0 - smoothstep(0.15, 0.7, wallRise);
        const sx = (s.zFrac - 0.5) * 44;
        const sz = (dawnMix > 0.5 ? 156 : 2.8) + Math.sin(s.phase + t) * 1.8;
        const sy = Math.max(0.15, groundY(sx, sz)) + life * 0.9 * waveAmp;
        const sc = s.scaleBase * (0.28 + life * 0.42) * active * (0.35 + 0.55 * waveAmp);
        dummy.position.set(sx, sy, sz);
        dummy.scale.set(sc * 1.3, sc * 0.55, 1);
      } else if (showWalls) {
        const z = 4 + s.zFrac * 148;
        const localRise = smoothstep(z - 14, z + 6, partFrontZ) * wallRise;
        const inWallLean = smoothstep(0, 0.45, collapseMix) * (corridorHalfW + 1.5);
        const baseX = s.side * Math.max(0.5, corridorHalfW + 0.6 - inWallLean * 0.85 + Math.sin(s.phase) * 1.5);
        const h =
          s.band === "crest"
            ? (39 + life * 8) * localRise * (1 - smoothstep(0.4, 1.0, collapseMix) * 0.85)
            : (groundY(baseX, z) + 0.8 + life * 7) * localRise;
        const sc = s.scaleBase * (0.65 + life * 0.9 + collapseBurst * 2.4) * localRise;
        dummy.position.set(baseX + s.side * (life * 1.4 * (1 - collapseBurst)), h, z);
        dummy.scale.set(sc * 1.2, sc, 1);
      } else if (collapseBurst > 0.05) {
        const z = 12 + s.zFrac * 130;
        const sc = s.scaleBase * (1.8 + collapseBurst * 4.2);
        dummy.position.set((s.zFrac - 0.5) * 18, 2 + life * 26 * collapseBurst, z);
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
