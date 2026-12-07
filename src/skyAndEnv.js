import * as THREE from "three";
import { PALETTE } from "./constants.js";

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  varying vec3 vWorldDir;
  uniform float uTime;
  uniform float uDawnMix;
  uniform float uPartBeam;
  uniform float uLightning;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.03 + vec2(17.1, 9.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, -0.2, 1.0);
    float hPos = clamp(dir.y, 0.0, 1.0);

    // Storm twilight palette -> radiant dawn palette
    vec3 stormZenith = vec3(0.035, 0.068, 0.125);
    vec3 stormMid = vec3(0.095, 0.215, 0.275);
    vec3 stormHorizon = vec3(0.22, 0.28, 0.30);

    vec3 dawnZenith = vec3(0.11, 0.24, 0.38);
    vec3 dawnMid = vec3(0.32, 0.44, 0.52);
    vec3 dawnHorizon = vec3(0.94, 0.62, 0.29);

    vec3 zenith = mix(stormZenith, dawnZenith, uDawnMix);
    vec3 mid = mix(stormMid, dawnMid, uDawnMix);
    vec3 horizon = mix(stormHorizon, dawnHorizon, uDawnMix);

    vec3 col = mix(horizon, mid, smoothstep(0.0, 0.24, hPos));
    col = mix(col, zenith, smoothstep(0.20, 0.78, hPos));

    // Swirling storm clouds projected onto sky dome
    vec2 cloudUV = dir.xz / (abs(dir.y) + 0.28);
    float cloud1 = fbm(cloudUV * 1.15 + vec2(uTime * 0.022, -uTime * 0.015));
    float cloud2 = fbm(cloudUV * 2.4 + vec2(-uTime * 0.035, uTime * 0.018));
    float clouds = smoothstep(0.38, 0.78, cloud1 * 0.65 + cloud2 * 0.35);

    vec3 cloudDark = mix(vec3(0.025, 0.048, 0.085), vec3(0.48, 0.36, 0.32), uDawnMix);
    vec3 cloudEdge = mix(vec3(0.22, 0.36, 0.44), vec3(1.05, 0.74, 0.40), uDawnMix);
    float eastAlign = max(0.0, dot(normalize(vec2(dir.x, dir.z + 0.0001)), vec2(0.0, 1.0)));

    col = mix(col, cloudDark, clouds * mix(0.68, 0.26, uDawnMix) * smoothstep(0.02, 0.32, hPos));
    col += cloudEdge * pow(clouds, 2.0) * (0.14 + 0.45 * uDawnMix) * (0.35 + 0.65 * eastAlign);

    // Distant storm lightning flash inside clouds
    float boltMask = smoothstep(0.55, 0.85, cloud2) * smoothstep(0.08, 0.45, hPos);
    col += vec3(0.55, 0.78, 0.98) * uLightning * boltMask * 1.4;

    // Piercing eastern dawn glow / corridor break (+Z direction)
    vec3 sunDir = normalize(vec3(0.0, mix(0.08, 0.16, uDawnMix), 1.0));
    float sunDot = max(0.0, dot(dir, sunDir));
    float sunHalo = pow(sunDot, 12.0) * (0.28 + 1.15 * uDawnMix + 0.85 * uPartBeam);
    float sunCore = pow(sunDot, 120.0) * (0.35 + 1.8 * max(uDawnMix, uPartBeam));
    col += vec3(1.0, 0.78, 0.42) * sunHalo;
    col += vec3(1.35, 1.15, 0.78) * sunCore;

    // Below horizon blend
    col = mix(col, stormZenith * 0.5, smoothstep(0.0, -0.15, h));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const SHAFT_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SHAFT_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform float uIntensity;
  uniform float uTime;
  void main() {
    float edgeX = sin(vUv.x * 3.14159265);
    edgeX = pow(max(0.0, edgeX), 1.8);
    float fadeY = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
    float shimmer = 0.85 + 0.15 * sin(vUv.x * 18.0 + uTime * 0.9);
    float alpha = edgeX * fadeY * shimmer * uIntensity;
    vec3 col = mix(vec3(1.0, 0.80, 0.46), vec3(0.78, 0.95, 0.92), vUv.y * 0.35);
    gl_FragColor = vec4(col, alpha);
  }
`;

export function createSkyAndEnvironment(renderer) {
  const group = new THREE.Group();

  const skyUniforms = {
    uTime: { value: 0 },
    uDawnMix: { value: 0 },
    uPartBeam: { value: 0 },
    uLightning: { value: 0 },
  };

  const skyGeo = new THREE.SphereGeometry(430, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyMesh);

  // Translucent divine light shafts breaking down through parted sea canyon
  const shaftUniforms = {
    uIntensity: { value: 0 },
    uTime: { value: 0 },
  };
  const shaftMat = new THREE.ShaderMaterial({
    vertexShader: SHAFT_VERT,
    fragmentShader: SHAFT_FRAG,
    uniforms: shaftUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const shaftsGroup = new THREE.Group();
  const shaftSpecs = [
    { x: 0, z: 75, w: 22, h: 110, rotY: 0.15, tiltX: -0.22 },
    { x: -3.5, z: 98, w: 18, h: 115, rotY: -0.45, tiltX: -0.20 },
    { x: 3.5, z: 118, w: 18, h: 115, rotY: 0.52, tiltX: -0.24 },
    { x: 0, z: 142, w: 26, h: 120, rotY: 0.0, tiltX: -0.18 },
  ];
  const shaftGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
  for (const s of shaftSpecs) {
    const m = new THREE.Mesh(shaftGeo, shaftMat);
    m.position.set(s.x, 42, s.z);
    m.scale.set(s.w, s.h, 1);
    m.rotation.set(s.tiltX, s.rotY, 0);
    shaftsGroup.add(m);
  }
  group.add(shaftsGroup);

  // Build procedural HDR environment IBL once via PMREMGenerator
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(PALETTE.skyZenith);

  const envUpper = new THREE.Mesh(
    new THREE.SphereGeometry(20, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0x163242, side: THREE.BackSide })
  );
  envScene.add(envUpper);

  // Warm horizon panel (+Z) and teal rim panels for specular reflections on wet rocks/bronze
  const horizonGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE.focalGold).multiplyScalar(2.8), side: THREE.DoubleSide })
  );
  horizonGlow.position.set(0, 2.5, 14);
  envScene.add(horizonGlow);

  const tealLeft = new THREE.Mesh(
    new THREE.PlaneGeometry(22, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x288c96).multiplyScalar(1.6), side: THREE.DoubleSide })
  );
  tealLeft.position.set(-14, 3, 0);
  tealLeft.rotation.y = Math.PI * 0.5;
  envScene.add(tealLeft);

  const tealRight = tealLeft.clone();
  tealRight.position.set(14, 3, 0);
  tealRight.rotation.y = -Math.PI * 0.5;
  envScene.add(tealRight);

  const envTarget = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();

  // Key directional light (warm eastern break) + storm sky hemisphere + subtle cool fill
  const hemiLight = new THREE.HemisphereLight(0x3a6a82, 0x181512, 0.85);
  const keyLight = new THREE.DirectionalLight(0xffcb82, 2.7);
  keyLight.position.set(18, 34, 130);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.025;
  keyLight.shadow.camera.near = 5;
  keyLight.shadow.camera.far = 260;
  const sc = 52;
  keyLight.shadow.camera.left = -sc;
  keyLight.shadow.camera.right = sc;
  keyLight.shadow.camera.top = sc;
  keyLight.shadow.camera.bottom = -sc;

  const rimFill = new THREE.DirectionalLight(0x4ba3b3, 0.75);
  rimFill.position.set(-45, 28, -35);

  group.add(hemiLight, keyLight, keyLight.target, rimFill);

  // Staff miracle burst point light
  const miracleLight = new THREE.PointLight(PALETTE.focalGold, 0, 55, 1.6);
  miracleLight.position.set(0, 2.2, -1.5);
  group.add(miracleLight);

  function updateSkyAndLights(t, { dawnMix, partBeam, lightning, miraclePulse, focusZ }) {
    skyUniforms.uTime.value = t;
    skyUniforms.uDawnMix.value = dawnMix;
    skyUniforms.uPartBeam.value = partBeam;
    skyUniforms.uLightning.value = lightning;

    shaftUniforms.uTime.value = t;
    shaftUniforms.uIntensity.value = Math.max(0, partBeam * 0.24 + dawnMix * 0.14);
    shaftsGroup.visible = shaftUniforms.uIntensity.value > 0.005;

    // Move tight directional shadow frustum cleanly around active focal Z
    keyLight.target.position.set(0, 0, focusZ);
    keyLight.position.set(16, 26 + dawnMix * 12, focusZ + 85);
    keyLight.intensity = 2.3 + partBeam * 1.1 + dawnMix * 1.2 + lightning * 1.4;
    keyLight.color.setHex(lightning > 0.25 ? 0xd2ebff : dawnMix > 0.5 ? 0xffd592 : 0xffb86a);

    hemiLight.intensity = 0.72 + dawnMix * 0.55 + partBeam * 0.25;
    rimFill.intensity = 0.70 + lightning * 1.3;

    miracleLight.intensity = miraclePulse * 48.0;
  }

  return {
    group,
    envMap: envTarget.texture,
    updateSkyAndLights,
    miracleLight,
  };
}
