import * as THREE from "three";
import { PALETTE, clamp, groundY, lerp } from "./constants.js";

export function createMosesAndStaff(tex) {
  const root = new THREE.Group();

  const innerRobeMat = new THREE.MeshPhysicalMaterial({
    color: PALETTE.heroInner,
    map: tex.clothMap,
    bumpMap: tex.clothBump,
    bumpScale: 0.04,
    roughness: 0.85,
    sheen: 0.45,
    sheenRoughness: 0.78,
    sheenColor: new THREE.Color(0x9a6d4b),
  });

  const outerCloakMat = new THREE.MeshPhysicalMaterial({
    color: PALETTE.heroCloak,
    map: tex.clothMap,
    bumpMap: tex.clothBump,
    bumpScale: 0.05,
    roughness: 0.78,
    sheen: 0.65,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color(0xf0cba0),
    side: THREE.DoubleSide,
  });

  const headwrapMat = new THREE.MeshPhysicalMaterial({
    color: PALETTE.heroHeadwrap,
    map: tex.clothMap,
    bumpMap: tex.clothBump,
    bumpScale: 0.03,
    roughness: 0.80,
    sheen: 0.5,
  });

  const skinDarkMat = new THREE.MeshStandardMaterial({
    color: 0x6f4b36,
    roughness: 0.72,
  });

  const beardMat = new THREE.MeshStandardMaterial({
    color: 0x201612,
    roughness: 0.90,
  });

  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.94, 0);
  root.add(pelvis);

  const skirtPts = [
    new THREE.Vector2(0.28, -0.88),
    new THREE.Vector2(0.25, -0.58),
    new THREE.Vector2(0.20, -0.22),
    new THREE.Vector2(0.18, 0.04),
  ];
  const skirtMesh = new THREE.Mesh(new THREE.LatheGeometry(skirtPts, 24), innerRobeMat);
  skirtMesh.castShadow = true;
  skirtMesh.receiveShadow = true;
  pelvis.add(skirtMesh);

  const footGeo = new THREE.BoxGeometry(0.11, 0.07, 0.24);
  const leftFoot = new THREE.Mesh(footGeo, beardMat);
  leftFoot.position.set(-0.11, -0.905, 0.04);
  const rightFoot = new THREE.Mesh(footGeo, beardMat);
  rightFoot.position.set(0.11, -0.905, 0.04);
  pelvis.add(leftFoot, rightFoot);

  const torso = new THREE.Group();
  pelvis.add(torso);

  const torsoPts = [
    new THREE.Vector2(0.17, 0.0),
    new THREE.Vector2(0.155, 0.16),
    new THREE.Vector2(0.205, 0.42),
    new THREE.Vector2(0.19, 0.53),
    new THREE.Vector2(0.08, 0.58),
  ];
  const torsoMesh = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 24), innerRobeMat);
  torsoMesh.castShadow = true;
  torso.add(torsoMesh);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.182, 0.10, 20), outerCloakMat);
  belt.position.y = 0.08;
  belt.castShadow = true;
  torso.add(belt);

  // Layered shoulder mantle overlapping cloak top cleanly (no gap!)
  const capeShoulder = new THREE.Mesh(
    new THREE.SphereGeometry(0.285, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
    outerCloakMat
  );
  capeShoulder.scale.set(1.12, 0.78, 1.02);
  capeShoulder.position.set(0, 0.47, -0.05);
  capeShoulder.castShadow = true;
  torso.add(capeShoulder);

  function makeCloakPanel(widthTop, widthBot, length, segX = 8, segY = 12) {
    const geo = new THREE.PlaneGeometry(1.0, length, segX, segY);
    geo.translate(0, -length * 0.5, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i); // -0.5 .. +0.5
      const py = pos.getY(i);
      const frac = -py / length;
      const w = lerp(widthTop, widthBot, frac);
      const pleat = Math.sin(u * Math.PI * 6.0) * 0.032 * (0.3 + 0.7 * frac);
      pos.setX(i, u * w);
      pos.setZ(i, -0.06 * Math.sin(frac * Math.PI) - frac * 0.14 + pleat);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, outerCloakMat);
    mesh.castShadow = true;
    return { mesh, baseGeoPos: new Float32Array(pos.array), length };
  }

  // Tuck backCloak top inside shoulder mantle (y=0.51, z=-0.20) with pleated folds
  const backCloak = makeCloakPanel(0.42, 0.74, 1.38, 8, 12);
  backCloak.mesh.position.set(0, 0.51, -0.20);
  torso.add(backCloak.mesh);

  const leftCloak = makeCloakPanel(0.28, 0.44, 1.24, 6, 10);
  leftCloak.mesh.position.set(-0.24, 0.48, -0.06);
  leftCloak.mesh.rotation.y = Math.PI * 0.44;
  torso.add(leftCloak.mesh);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.59, 0.01);
  torso.add(headGroup);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.115, 18, 16), skinDarkMat);
  headMesh.scale.set(0.92, 1.12, 0.98);
  headMesh.position.y = 0.11;
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  const beardMesh = new THREE.Mesh(new THREE.ConeGeometry(0.088, 0.16, 14), beardMat);
  beardMesh.rotation.x = Math.PI;
  beardMesh.position.set(0, 0.02, 0.055);
  headGroup.add(beardMesh);

  const turbanBase = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.044, 12, 22), headwrapMat);
  turbanBase.rotation.x = Math.PI * 0.5;
  turbanBase.rotation.y = 0.1;
  turbanBase.position.set(0, 0.19, 0.0);
  turbanBase.castShadow = true;
  headGroup.add(turbanBase);

  const turbanCrown = new THREE.Mesh(new THREE.SphereGeometry(0.125, 18, 14), headwrapMat);
  turbanCrown.scale.set(1.02, 0.85, 1.05);
  turbanCrown.position.set(0, 0.21, -0.01);
  turbanCrown.castShadow = true;
  headGroup.add(turbanCrown);

  const neckVeil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.16, 0.26, 16, 1, true, Math.PI * 0.55, Math.PI * 0.9),
    headwrapMat
  );
  neckVeil.position.set(0, 0.05, -0.02);
  headGroup.add(neckVeil);

  const shoulderL = new THREE.Group();
  shoulderL.rotation.order = "ZYX";
  shoulderL.position.set(-0.24, 0.46, 0.0);
  torso.add(shoulderL);

  const upperArmGeo = new THREE.CylinderGeometry(0.068, 0.058, 0.30, 12);
  upperArmGeo.translate(0, -0.15, 0);
  const forearmGeo = new THREE.CylinderGeometry(0.056, 0.046, 0.26, 12);
  forearmGeo.translate(0, -0.13, 0);
  const handGeo = new THREE.SphereGeometry(0.048, 10, 10);

  const upperArmL = new THREE.Mesh(upperArmGeo, outerCloakMat);
  upperArmL.castShadow = true;
  shoulderL.add(upperArmL);
  const elbowL = new THREE.Group();
  elbowL.position.set(0, -0.30, 0);
  shoulderL.add(elbowL);
  const forearmL = new THREE.Mesh(forearmGeo, innerRobeMat);
  forearmL.castShadow = true;
  elbowL.add(forearmL);
  const handL = new THREE.Mesh(handGeo, skinDarkMat);
  handL.position.set(0, -0.26, 0);
  elbowL.add(handL);

  const shoulderR = new THREE.Group();
  shoulderR.rotation.order = "ZYX";
  shoulderR.position.set(0.24, 0.46, 0.0);
  torso.add(shoulderR);

  const upperArmR = new THREE.Mesh(upperArmGeo, outerCloakMat);
  upperArmR.castShadow = true;
  shoulderR.add(upperArmR);
  const elbowR = new THREE.Group();
  elbowR.position.set(0, -0.30, 0);
  shoulderR.add(elbowR);
  const forearmR = new THREE.Mesh(forearmGeo, innerRobeMat);
  forearmR.castShadow = true;
  elbowR.add(forearmR);
  const handR = new THREE.Group();
  handR.position.set(0, -0.26, 0);
  elbowR.add(handR);
  handR.add(new THREE.Mesh(handGeo, skinDarkMat));

  const staffPivot = new THREE.Group();
  handR.add(staffPivot);

  const staffCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -1.04, 0),
    new THREE.Vector3(0.008, -0.52, 0.006),
    new THREE.Vector3(-0.006, 0.0, -0.005),
    new THREE.Vector3(0.012, 0.48, 0.010),
    new THREE.Vector3(-0.015, 0.82, -0.008),
    new THREE.Vector3(0.025, 1.02, 0.015),
  ]);
  const staffGeo = new THREE.TubeGeometry(staffCurve, 32, 0.025, 10, false);
  const staffMat = new THREE.MeshStandardMaterial({
    color: PALETTE.staffWood,
    map: tex.woodMap,
    bumpMap: tex.woodBump,
    bumpScale: 0.06,
    roughness: 0.62,
    emissive: new THREE.Color(0x885218),
    emissiveIntensity: 0.0,
  });
  const staffMesh = new THREE.Mesh(staffGeo, staffMat);
  staffMesh.castShadow = true;
  staffPivot.add(staffMesh);

  const crownKnob = new THREE.Mesh(new THREE.DodecahedronGeometry(0.044, 1), staffMat);
  crownKnob.scale.set(1.1, 1.4, 0.95);
  crownKnob.position.set(0.025, 1.03, 0.015);
  staffPivot.add(crownKnob);

  const bronzeRingMat = new THREE.MeshStandardMaterial({
    color: PALETTE.staffBronze,
    map: tex.bronzeMap,
    roughness: 0.35,
    metalness: 0.85,
  });
  const collarRing = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.007, 8, 16), bronzeRingMat);
  collarRing.rotation.x = Math.PI * 0.5;
  collarRing.position.set(-0.004, 0.08, 0);
  staffPivot.add(collarRing);

  // Soft radial billboard sprite halo (never a hard sphere edge!)
  const haloMat = new THREE.SpriteMaterial({
    map: tex.spraySprite,
    color: PALETTE.focalGold,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const staffHalo = new THREE.Sprite(haloMat);
  staffHalo.position.set(0.025, 1.02, 0.015);
  staffHalo.scale.set(0.45, 0.45, 1);
  staffPivot.add(staffHalo);

  function animateCloakPanel(panel, t, windStrength, phaseOff) {
    const pos = panel.mesh.geometry.attributes.position;
    const base = panel.baseGeoPos;
    const len = panel.length;
    for (let i = 0; i < pos.count; i++) {
      const bx = base[i * 3];
      const by = base[i * 3 + 1];
      const bz = base[i * 3 + 2];
      const frac = clamp(-by / len, 0, 1);
      const flutter =
        Math.sin(t * 4.4 - frac * 5.2 + phaseOff + bx * 3.0) * 0.14 * windStrength +
        Math.cos(t * 2.9 - frac * 3.0 + phaseOff) * 0.08 * windStrength;
      const liftZ = frac * frac * (0.28 * windStrength + flutter);
      pos.setXYZ(i, bx + flutter * 0.25 * frac, by + Math.abs(flutter) * 0.05 * frac, bz + liftZ);
    }
    pos.needsUpdate = true;
  }

  function updateMoses(t, state) {
    const {
      x,
      z,
      yaw = 0,
      walkPhase = 0,
      walkAmp = 0,
      staffRaise = 0,
      strikeSnap = 0,
      windStrength = 1.0,
      glowAmount = 0.0,
    } = state;

    const gy = groundY(x, z);
    const strideBob = Math.abs(Math.sin(walkPhase)) * 0.045 * walkAmp;
    root.position.set(x, gy + strideBob, z);
    root.rotation.y = yaw;

    const breath = Math.sin(t * 1.9) * 0.012;
    torso.position.y = breath;
    torso.rotation.x = lerp(0.04, -0.05, staffRaise) + strikeSnap * 0.16;
    headGroup.rotation.x = lerp(0.02, -0.14, staffRaise) + strikeSnap * 0.12;

    shoulderL.rotation.z = -0.14 - 0.04 * windStrength;
    shoulderL.rotation.x = 0.08 + Math.sin(walkPhase) * 0.35 * walkAmp;
    elbowL.rotation.x = -0.35;

    // Rest stance: staff vertical planted cleanly on groundY
    const restShZ = 0.12;
    const restShX = -0.46;
    const restElX = -0.62;
    const restStaffX = 1.08;

    // Raised stance: arm abducted outward +X and lifted forward-up toward storm sky (clear of turban!)
    const highShZ = 0.44;
    const highShX = -2.18;
    const highElX = -0.22;
    const highStaffX = 0.56;

    // Strike stance: drives staff downward onto wet rock
    const strikeShZ = 0.10;
    const strikeShX = -0.58;
    const strikeElX = -0.48;
    const strikeStaffX = 1.06;

    const armT = clamp(staffRaise * (1 - strikeSnap), 0, 1);
    let shZ = lerp(restShZ, highShZ, armT);
    let shX = lerp(restShX, highShX, armT);
    let elX = lerp(restElX, highElX, armT);
    let stX = lerp(restStaffX, highStaffX, armT);

    if (strikeSnap > 0.001) {
      shZ = lerp(shZ, strikeShZ, strikeSnap);
      shX = lerp(shX, strikeShX, strikeSnap);
      elX = lerp(elX, strikeElX, strikeSnap);
      stX = lerp(stX, strikeStaffX, strikeSnap);
    }

    shX += Math.sin(walkPhase + Math.PI) * 0.16 * walkAmp * (1 - armT);

    shoulderR.rotation.set(shX, 0, shZ);
    elbowR.rotation.x = elX;
    staffPivot.rotation.set(stX, 0, -shZ * 0.45);

    leftFoot.position.z = 0.04 + Math.sin(walkPhase) * 0.14 * walkAmp;
    rightFoot.position.z = 0.04 - Math.sin(walkPhase) * 0.14 * walkAmp;

    animateCloakPanel(backCloak, t, windStrength + walkAmp * 0.45, 0.0);
    animateCloakPanel(leftCloak, t, windStrength + walkAmp * 0.45, 1.7);

    staffMat.emissiveIntensity = glowAmount * 0.9;
    haloMat.opacity = clamp(glowAmount, 0, 1) * 0.45;
    const hs = 0.42 + Math.sin(t * 8.0) * 0.06 + glowAmount * 0.35;
    staffHalo.scale.set(hs, hs, 1);
  }

  return { group: root, updateMoses };
}
