import * as THREE from "three";
import { PALETTE, clamp, groundY, lerp, smoothstep } from "./constants.js";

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

  // Lower skirted tunic / legs rooted at pelvis (y = 0.94)
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.94, 0);
  root.add(pelvis);

  // Sculpted Lathe robe skirt (reaches from pelvis down to ankle y=-0.88)
  const skirtPts = [
    new THREE.Vector2(0.28, -0.88),
    new THREE.Vector2(0.25, -0.58),
    new THREE.Vector2(0.20, -0.22),
    new THREE.Vector2(0.18, 0.04),
  ];
  const skirtGeo = new THREE.LatheGeometry(skirtPts, 24);
  const skirtMesh = new THREE.Mesh(skirtGeo, innerRobeMat);
  skirtMesh.castShadow = true;
  skirtMesh.receiveShadow = true;
  pelvis.add(skirtMesh);

  // Sandaled feet anchored at local y = 0
  const footGeo = new THREE.BoxGeometry(0.11, 0.07, 0.24);
  const leftFoot = new THREE.Mesh(footGeo, beardMat);
  leftFoot.position.set(-0.11, -0.905, 0.04);
  const rightFoot = new THREE.Mesh(footGeo, beardMat);
  rightFoot.position.set(0.11, -0.905, 0.04);
  pelvis.add(leftFoot, rightFoot);

  // Upper torso
  const torso = new THREE.Group();
  pelvis.add(torso);

  const torsoPts = [
    new THREE.Vector2(0.17, 0.0),
    new THREE.Vector2(0.16, 0.16),
    new THREE.Vector2(0.22, 0.42),
    new THREE.Vector2(0.20, 0.53),
    new THREE.Vector2(0.08, 0.58),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 24);
  const torsoMesh = new THREE.Mesh(torsoGeo, innerRobeMat);
  torsoMesh.castShadow = true;
  torso.add(torsoMesh);

  // Woven sash belt
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.182, 0.10, 20), outerCloakMat);
  belt.position.y = 0.08;
  belt.castShadow = true;
  torso.add(belt);

  // Layered shoulder mantle
  const capeShoulder = new THREE.Mesh(
    new THREE.SphereGeometry(0.255, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.46),
    outerCloakMat
  );
  capeShoulder.scale.set(1.12, 0.72, 0.92);
  capeShoulder.position.set(0, 0.46, -0.02);
  capeShoulder.castShadow = true;
  torso.add(capeShoulder);

  // Articulated flowing outer cloak panels (back + left/right drapes)
  function makeCloakPanel(width, length, segY = 10) {
    const geo = new THREE.PlaneGeometry(width, length, 4, segY);
    geo.translate(0, -length * 0.5, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const frac = -py / length;
      // Curve gently outward and flare at bottom hem
      pos.setX(i, px * (0.72 + frac * 0.55));
      pos.setZ(i, -0.05 * Math.sin(frac * Math.PI) - frac * 0.12);
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, outerCloakMat);
    mesh.castShadow = true;
    return { mesh, baseGeoPos: new Float32Array(pos.array), length };
  }

  const backCloak = makeCloakPanel(0.56, 1.32, 12);
  backCloak.mesh.position.set(0, 0.48, -0.17);
  torso.add(backCloak.mesh);

  const leftCloak = makeCloakPanel(0.32, 1.24, 10);
  leftCloak.mesh.position.set(-0.23, 0.47, -0.04);
  leftCloak.mesh.rotation.y = Math.PI * 0.42;
  torso.add(leftCloak.mesh);

  // Head & dignified turban/headwrap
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

  // Layered Imamah turban + draped back veil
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

  const neckVeil = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.26, 16, 1, true, Math.PI * 0.55, Math.PI * 0.9), headwrapMat);
  neckVeil.position.set(0, 0.05, -0.02);
  headGroup.add(neckVeil);

  // Articulated Arms (ZYX order for natural shoulder abduction then flexion)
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
  const handRMesh = new THREE.Mesh(handGeo, skinDarkMat);
  handR.add(handRMesh);

  // Wooden Staff (Tongkat Musa) nested inside handR pivot so grip never drifts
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
  const staffGeo = new THREE.TubeGeometry(staffCurve, 32, 0.024, 10, false);
  const staffMat = new THREE.MeshStandardMaterial({
    color: PALETTE.staffWood,
    map: tex.woodMap,
    bumpMap: tex.woodBump,
    bumpScale: 0.06,
    roughness: 0.62,
  });
  const staffMesh = new THREE.Mesh(staffGeo, staffMat);
  staffMesh.castShadow = true;
  staffPivot.add(staffMesh);

  // Gnarled crown knot & bronze collar band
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

  // Subtle divine amber glow ring around staff upper knot during miracle beats
  const glowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(PALETTE.focalGold).multiplyScalar(2.8),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const staffHalo = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), glowMat);
  staffHalo.position.set(0.025, 1.02, 0.015);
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

    // Gentle breathing + noble forward lean during staff strike
    const breath = Math.sin(t * 1.9) * 0.012;
    torso.position.y = breath;
    torso.rotation.x = lerp(0.04, -0.06, staffRaise) + strikeSnap * 0.18;
    headGroup.rotation.x = lerp(0.02, -0.14, staffRaise) + strikeSnap * 0.12;

    // Left arm balances naturally
    shoulderL.rotation.z = -0.14 - 0.04 * windStrength;
    shoulderL.rotation.x = 0.08 + Math.sin(walkPhase) * 0.35 * walkAmp;
    elbowL.rotation.x = -0.35;

    // Right arm & staff kinematics:
    // Resting stance (staffRaise=0): arm held forward/down so bottom tip sits right at groundY!
    const restShZ = 0.12;
    const restShX = -0.46;
    const restElX = -0.62;
    const restStaffX = 1.08; // compensates arm pitch so staff stands vertically planted at groundY

    // Raised stance (staffRaise=1): arm raised high, staff thrust diagonally heavenward
    const highShZ = 0.28;
    const highShX = -2.18;
    const highElX = -0.24;
    const highStaffX = 0.62;

    // Driven strike stance (strikeSnap=1): arm slams firmly down planting staff onto rock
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

    // Add walk swing only when not raising staff
    shX += Math.sin(walkPhase + Math.PI) * 0.16 * walkAmp * (1 - armT);

    shoulderR.rotation.set(shX, 0, shZ);
    elbowR.rotation.x = elX;
    staffPivot.rotation.set(stX, 0, -shZ * 0.6);

    // Subtle foot stagger while walking
    leftFoot.position.z = 0.04 + Math.sin(walkPhase) * 0.14 * walkAmp;
    rightFoot.position.z = 0.04 - Math.sin(walkPhase) * 0.14 * walkAmp;

    // Animate cloth drapes in storm wind
    animateCloakPanel(backCloak, t, windStrength + walkAmp * 0.45, 0.0);
    animateCloakPanel(leftCloak, t, windStrength + walkAmp * 0.45, 1.7);

    glowMat.opacity = clamp(glowAmount, 0, 1) * 0.85;
    staffHalo.scale.setScalar(0.8 + Math.sin(t * 9.0) * 0.18 + glowAmount * 0.7);
  }

  return { group: root, updateMoses };
}
