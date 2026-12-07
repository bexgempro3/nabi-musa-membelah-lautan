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

    vec3 stormZenith = vec3(0.014, 0.030, 0.064);
    vec3 stormMid = vec3(0.035, 0.088, 0.135);
    vec3 stormHorizon = vec3(0.075, 0.132, 0.168);

    vec3 dawnZenith = vec3(0.09, 0.21, 0.35);
    vec3 dawnMid = vec3(0.26, 0.38, 0.48);
    vec3 dawnHorizon = vec3(0.86, 0.52, 0.22);

    vec3 zenith = mix(stormZenith, dawnZenith, uDawnMix);
    vec3 mid = mix(stormMid, dawnMid, uDawnMix);
    vec3 horizon = mix(stormHorizon, dawnHorizon, uDawnMix);

    vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, hPos));
    col = mix(col, zenith, smoothstep(0.18, 0.72, hPos));

    vec2 cloudUV = dir.xz / (abs(dir.y) + 0.26);
    float cloud1 = fbm(cloudUV * 1.15 + vec2(uTime * 0.022, -uTime * 0.015));
    float cloud2 = fbm(cloudUV * 2.4 + vec2(-uTime * 0.035, uTime * 0.018));
    float clouds = smoothstep(0.36, 0.78, cloud1 * 0.65 + cloud2 * 0.35);

    vec3 cloudDark = mix(vec3(0.010, 0.022, 0.044), vec3(0.42, 0.30, 0.26), uDawnMix);
    vec3 cloudEdge = mix(vec3(0.13, 0.24, 0.32), vec3(0.95, 0.65, 0.32), uDawnMix);
    float eastAlign = max(0.0, dot(normalize(vec2(dir.x, dir.z + 0.0001)), vec2(0.0, 1.0)));

    col = mix(col, cloudDark, clouds * mix(0.76, 0.28, uDawnMix) * smoothstep(0.02, 0.30, hPos));
    col += cloudEdge * pow(clouds, 2.2) * (0.10 + 0.38 * uDawnMix + 0.18 * uPartBeam) * (0.25 + 0.75 * eastAlign);

    float boltMask = smoothstep(0.54, 0.84, cloud2) * smoothstep(0.08, 0.45, hPos);
    col += vec3(0.48, 0.72, 0.96) * uLightning * boltMask * 1.5;

    vec3 sunDir = normalize(vec3(0.0, mix(0.09, 0.16, uDawnMix), 1.0));
    float sunDot = max(0.0, dot(dir, sunDir));
    float beamVis = clamp(uPartBeam * 0.85 + uDawnMix, 0.0, 1.0);
    float sunHalo = pow(sunDot, 26.0) * (0.02 + 0.52 * uDawnMix + 0.34 * uPartBeam);
    float sunCore = pow(sunDot, 160.0) * (0.01 + 0.58 * beamVis);
    col += vec3(0.96, 0.62, 0.26) * sunHalo;
    col += vec3(1.12, 0.86, 0.48) * sunCore;

    col = mix(col, stormZenith * 0.4, smoothstep(0.0, -0.15, h));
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
    edgeX = pow(max(0.0, edgeX), 2.2);
    float fadeY = smoothstep(0.0, 0.24, vUv.y) * smoothstep(1.0, 0.22, vUv.y);
    float shimmer = 0.86 + 0.14 * sin(vUv.x * 16.0 + uTime * 0.9);
    float alpha = edgeX * fadeY * shimmer * uIntensity;
    vec3 col = mix(vec3(0.95, 0.68, 0.34), vec3(0.55, 0.88, 0.86), vUv.y * 0.35);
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
  skyMesh.frustumCulled = false;
  group.add(skyMesh);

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
    { x: -1, z: 78, w: 14, h: 105, rotY: 0.28, tiltX: -0.24, tiltZ: 0.26 },
    { x: 2, z: 102, w: 12, h: 110, rotY: -0.35, tiltX: -0.22, tiltZ: 0.24 },
    { x: -2, z: 124, w: 13, h: 110, rotY: 0.42, tiltX: -0.24, tiltZ: 0.22 },
  ];
  const shaftGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
  for (const s of shaftSpecs) {
    const m = new THREE.Mesh(shaftGeo, shaftMat);
    m.position.set(s.x, 40, s.z);
    m.scale.set(s.w, s.h, 1);
    m.rotation.set(s.tiltX, s.rotY, s.tiltZ);
    shaftsGroup.add(m);
  }
  group.add(shaftsGroup);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x091522);

  envScene.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(20, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0x0f2736, side: THREE.BackSide })
    )
  );

  const horizonGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 5),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE.focalGold).multiplyScalar(2.0), side: THREE.DoubleSide })
  );
  horizonGlow.position.set(0, 2.5, 14);
  envScene.add(horizonGlow);

  const tealLeft = new THREE.Mesh(
    new THREE.PlaneGeometry(22, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x1f7682).multiplyScalar(1.25), side: THREE.DoubleSide })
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

  const hemiLight = new THREE.HemisphereLight(0x285168, 0x16120e, 0.72);
  const keyLight = new THREE.DirectionalLight(0xffc272, 2.3);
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

  const rimFill = new THREE.DirectionalLight(0x3a8999, 0.85);
  rimFill.position.set(-45, 28, -35);

  group.add(hemiLight, keyLight, keyLight.target, rimFill);

  const miracleLight = new THREE.PointLight(PALETTE.focalGold, 0, 55, 1.6);
  miracleLight.position.set(0, 2.2, -1.5);
  group.add(miracleLight);

  function updateSkyAndLights(t, camera, { dawnMix, partBeam, lightning, miraclePulse, focusZ }) {
    skyMesh.position.copy(camera.position);
    skyUniforms.uTime.value = t;
    skyUniforms.uDawnMix.value = dawnMix;
    skyUniforms.uPartBeam.value = partBeam;
    skyUniforms.uLightning.value = lightning;

    shaftUniforms.uTime.value = t;
    shaftUniforms.uIntensity.value = Math.max(0, partBeam * 0.075 + dawnMix * 0.05);
    shaftsGroup.visible = shaftUniforms.uIntensity.value > 0.004;

    keyLight.target.position.set(0, 0, focusZ);
    keyLight.position.set(16, 26 + dawnMix * 12, focusZ + 85);
    keyLight.intensity = 2.0 + partBeam * 0.75 + dawnMix * 1.0 + lightning * 1.2;
    keyLight.color.setHex(lightning > 0.25 ? 0xd2ebff : dawnMix > 0.5 ? 0xffd592 : 0xffb664);

    hemiLight.intensity = 0.64 + dawnMix * 0.48 + partBeam * 0.20;
    rimFill.intensity = 0.78 + lightning * 1.25;

    miracleLight.intensity = miraclePulse * 18.0;
  }

  return {
    group,
    envMap: envTarget.texture,
    updateSkyAndLights,
    miracleLight,
  };
}
