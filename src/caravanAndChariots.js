import * as THREE from "three";
import { PALETTE, WORLD, clamp, groundY, lerp, mulberry32, smoothstep } from "./constants.js";

/**
 * Builds the Israelite caravan (instanced robed travelers + warm glowing reed lanterns)
 * and Pharaoh's 6 bronze war chariots with rotating spoked wheels & trailing dust plumes.
 */
export function createCaravanAndChariots(tex) {
  const group = new THREE.Group();

  // =========================================================================
  // 1. Israelite Caravan (54 robed figures + 28 glowing reed lanterns)
  // =========================================================================
  const personCount = 54;
  const lanternCount = 28;

  const bodyPts = [
    new THREE.Vector2(0.24, 0.0),
    new THREE.Vector2(0.21, 0.45),
    new THREE.Vector2(0.16, 1.05),
    new THREE.Vector2(0.19, 1.38),
    new THREE.Vector2(0.08, 1.50),
  ];
  const personBodyGeo = new THREE.LatheGeometry(bodyPts, 12);
  const personHeadGeo = new THREE.SphereGeometry(0.125, 10, 8);
  personHeadGeo.translate(0, 1.63, 0);

  const personBodyMat = new THREE.MeshPhysicalMaterial({
    map: tex.clothMap,
    bumpMap: tex.clothBump,
    bumpScale: 0.03,
    roughness: 0.86,
    sheen: 0.35,
  });
  const personHeadMat = new THREE.MeshStandardMaterial({
    color: 0xd4c3a8,
    map: tex.clothMap,
    roughness: 0.84,
  });

  const bodyInst = new THREE.InstancedMesh(personBodyGeo, personBodyMat, personCount);
  const headInst = new THREE.InstancedMesh(personHeadGeo, personHeadMat, personCount);
  bodyInst.castShadow = true;
  bodyInst.receiveShadow = true;
  headInst.castShadow = true;

  const robeSwatches = [
    new THREE.Color(0x7d644b),
    new THREE.Color(0x564a3e),
    new THREE.Color(0x9b805f),
    new THREE.Color(0x4b5358),
    new THREE.Color(0x8a5b44),
  ];
  const rng = mulberry32(7711);
  const crowdSeeds = Array.from({ length: personCount }, (_, i) => {
    bodyInst.setColorAt(i, robeSwatches[i % robeSwatches.length]);
    return {
      laneX: (rng() * 2 - 1) * 7.8,
      campX: -15.5 + rng() * 27.0,
      campZ: -19.5 + rng() * 14.5,
      rankOffset: (i / personCount) * 42.0 + (rng() - 0.5) * 2.5,
      scaleY: 0.86 + rng() * 0.22,
      phase: rng() * Math.PI * 2,
      hasLantern: i < lanternCount,
    };
  });
  bodyInst.instanceColor.needsUpdate = true;

  // Lantern poles & glowing warm flame cores
  const poleGeo = new THREE.CylinderGeometry(0.018, 0.022, 1.95, 6);
  poleGeo.translate(0, 0.975, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x4d3420, roughness: 0.85 });
  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lanternCount);

  const flameGeo = new THREE.OctahedronGeometry(0.115, 1);
  const flameMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(PALETTE.focalGold).multiplyScalar(2.6),
  });
  const flameInst = new THREE.InstancedMesh(flameGeo, flameMat, lanternCount);

  group.add(bodyInst, headInst, poleInst, flameInst);

  // 3 localized warm PointLights carried by the caravan
  const caravanLights = [
    new THREE.PointLight(0xffa445, 5.5, 22, 1.8),
    new THREE.PointLight(0xff9b38, 5.5, 22, 1.8),
    new THREE.PointLight(0xffad4e, 5.5, 22, 1.8),
  ];
  for (const pl of caravanLights) group.add(pl);

  // =========================================================================
  // 2. Pharaoh's 6 War Chariots (Bronze cabs, rotating spoked wheels, steeds, banners)
  // =========================================================================
  const chariotWoodMat = new THREE.MeshStandardMaterial({
    color: PALETTE.chariotDarkWood,
    map: tex.woodMap,
    roughness: 0.72,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: PALETTE.chariotBronze,
    map: tex.bronzeMap,
    roughnessMap: tex.bronzeRoughness,
    bumpMap: tex.bronzeBump,
    bumpScale: 0.05,
    metalness: 0.86,
    roughness: 0.34,
  });
  const steedMat = new THREE.MeshStandardMaterial({
    color: 0x1e1815,
    roughness: 0.65,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x26211e,
    metalness: 0.55,
    roughness: 0.45,
  });
  const bannerMat = new THREE.MeshPhysicalMaterial({
    color: PALETTE.bannerCrimson,
    map: tex.clothMap,
    roughness: 0.75,
    sheen: 0.4,
    side: THREE.DoubleSide,
  });

  function buildSpokedWheel(radius) {
    const wheel = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.045, 8, 24), bronzeMat);
    rim.rotation.y = Math.PI * 0.5;
    rim.castShadow = true;
    wheel.add(rim);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.16, 12), bronzeMat);
    hub.rotation.z = Math.PI * 0.5;
    wheel.add(hub);

    const spokeGeo = new THREE.CylinderGeometry(0.018, 0.018, radius * 1.92, 6);
    for (let s = 0; s < 4; s++) {
      const sp = new THREE.Mesh(spokeGeo, chariotWoodMat);
      sp.rotation.x = (s * Math.PI) / 4;
      wheel.add(sp);
    }
    return wheel;
  }

  function buildChariotUnit(index) {
    const unit = new THREE.Group();
    const wr = WORLD.chariotWheelRadius;

    // Axle & twin spoked wheels
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.82, 10), bronzeMat);
    axle.rotation.z = Math.PI * 0.5;
    axle.position.set(0, wr, 0);
    unit.add(axle);

    const wheelL = buildSpokedWheel(wr);
    wheelL.position.set(-0.90, wr, 0);
    const wheelR = buildSpokedWheel(wr);
    wheelR.position.set(0.90, wr, 0);
    unit.add(wheelL, wheelR);

    // D-shaped curved Egyptian cab
    const cabBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.72, 0.92, 16, 1, true, -Math.PI * 0.5, Math.PI),
      chariotWoodMat
    );
    cabBody.position.set(0, wr + 0.44, 0.08);
    cabBody.castShadow = true;
    unit.add(cabBody);

    const cabRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.76, 0.045, 8, 20, Math.PI),
      bronzeMat
    );
    cabRim.rotation.x = Math.PI * 0.5;
    cabRim.rotation.z = -Math.PI * 0.5;
    cabRim.position.set(0, wr + 0.90, 0.08);
    unit.add(cabRim);

    const cabFloor = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.08, 1.05), chariotWoodMat);
    cabFloor.position.set(0, wr + 0.02, 0.14);
    unit.add(cabFloor);

    // Draft pole forward to horses
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 2.55, 8), chariotWoodMat);
    pole.rotation.x = Math.PI * 0.48;
    pole.position.set(0, wr + 0.18, 1.35);
    unit.add(pole);

    // Two stylized warhorses pulling in front
    const horses = [];
    for (const hx of [-0.46, 0.46]) {
      const hGrp = new THREE.Group();
      hGrp.position.set(hx, 0, 2.55);

      const torsoH = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.95, 6, 12), steedMat);
      torsoH.rotation.x = Math.PI * 0.5;
      torsoH.position.set(0, 1.12, 0);
      torsoH.castShadow = true;
      hGrp.add(torsoH);

      const neckH = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.72, 10), steedMat);
      neckH.rotation.x = 0.55;
      neckH.position.set(0, 1.48, 0.56);
      hGrp.add(neckH);

      const headH = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.46, 10), steedMat);
      headH.rotation.x = Math.PI * 0.68;
      headH.position.set(0, 1.66, 0.85);
      hGrp.add(headH);

      const frontLegs = new THREE.Group();
      frontLegs.position.set(0, 0.95, 0.42);
      const backLegs = new THREE.Group();
      backLegs.position.set(0, 0.95, -0.42);
      const legGeo = new THREE.CylinderGeometry(0.06, 0.042, 0.95, 8);
      legGeo.translate(0, -0.475, 0);
      for (const lx of [-0.14, 0.14]) {
        frontLegs.add(new THREE.Mesh(legGeo, steedMat).translateX(lx));
        backLegs.add(new THREE.Mesh(legGeo, steedMat).translateX(lx));
      }
      hGrp.add(frontLegs, backLegs);
      unit.add(hGrp);
      horses.push({ hGrp, frontLegs, backLegs });
    }

    // Armored driver & spearman inside cab
    const soldierBody = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 1.15, 10), armorMat);
    soldierBody.position.set(-0.22, wr + 0.65, 0.05);
    soldierBody.castShadow = true;
    const soldierHead = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), bronzeMat);
    soldierHead.position.set(-0.22, wr + 1.32, 0.05);
    unit.add(soldierBody, soldierHead);

    // Tall bronze-tipped spear angled forward
    const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 2.55, 6), chariotWoodMat);
    spear.rotation.x = 0.58;
    spear.position.set(0.24, wr + 1.18, 0.42);
    unit.add(spear);

    // Battle banner fluttering from rear corner
    const bannerPole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.25, 6), bronzeMat);
    bannerPole.position.set(0.55, wr + 1.12, -0.18);
    unit.add(bannerPole);

    const bannerGeo = new THREE.PlaneGeometry(0.95, 0.52, 8, 3);
    bannerGeo.translate(-0.475, 0, 0);
    const bannerMesh = new THREE.Mesh(bannerGeo, bannerMat);
    bannerMesh.position.set(0.55, wr + 1.95, -0.18);
    bannerMesh.rotation.y = Math.PI * 0.5;
    unit.add(bannerMesh);

    // Warm torch mounted on lead chariots
    const torchCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff9b38).multiplyScalar(2.6) })
    );
    torchCore.position.set(-0.62, wr + 1.35, 0.22);
    unit.add(torchCore);

    group.add(unit);
    return {
      unit,
      wheelL,
      wheelR,
      horses,
      bannerMesh,
      bannerBase: new Float32Array(bannerGeo.attributes.position.array),
      phase: index * 1.15,
    };
  }

  const chariotSpecs = [
    { x: 0.0, zOff: 0.0 },
    { x: -5.8, zOff: -4.5 },
    { x: 5.8, zOff: -5.2 },
    { x: -11.0, zOff: -10.5 },
    { x: 11.2, zOff: -11.0 },
    { x: 0.6, zOff: -14.5 },
  ];
  const chariots = chariotSpecs.map((_, idx) => buildChariotUnit(idx));

  // Chariot warm pursuit light on lead chariot
  const pursuitLight = new THREE.PointLight(0xff8428, 12.0, 42, 1.5);
  group.add(pursuitLight);

  // =========================================================================
  // 3. Kicked-up Desert Dust Plume Particles (320 Instanced Sprites)
  // =========================================================================
  const dustCount = 320;
  const dustMat = new THREE.MeshBasicMaterial({
    map: tex.spraySprite,
    color: PALETTE.dustOchre,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const dustInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), dustMat, dustCount);
  dustInst.frustumCulled = false;
  group.add(dustInst);

  const dustSeeds = Array.from({ length: dustCount }, (_, i) => ({
    chariotIdx: i % chariots.length,
    phase: rng(),
    spreadX: (rng() - 0.5) * 3.4,
    speed: 0.55 + rng() * 0.65,
    scale: 1.8 + rng() * 3.2,
  }));

  const dummy = new THREE.Object3D();

  function updateCrowdAndChariots(t, camera, state) {
    const {
      caravanMarchProgress,
      caravanPanic,
      chariotFrontZ,
      chariotSpeedFactor,
      chariotSubmerged,
      wallRise,
    } = state;

    // --- Update Caravan ---
    let lightSumZ = 0;
    let lightSamples = 0;
    for (let i = 0; i < personCount; i++) {
      const c = crowdSeeds[i];
      let px, pz, yaw;

      if (caravanMarchProgress <= 0.001) {
        // Huddled nervously on western shore behind Musa
        px = c.campX + Math.sin(t * 1.4 + c.phase) * 0.12 * caravanPanic;
        pz = c.campZ;
        yaw = lerp(0.15, Math.PI * 0.85, caravanPanic); // turn back toward oncoming chariots during S2
      } else {
        // March cleanly down the corridor lane (-8..+8m) onto eastern dawn cliff (+164..+188m)
        const targetZ = 166 + (c.rankOffset * 0.32);
        const startZ = c.campZ;
        const localP = clamp(caravanMarchProgress * 1.18 - (c.rankOffset / 45.0) * 0.24, 0, 1);
        pz = lerp(startZ, targetZ, localP);
        // Funnel smoothly from wide shore camp into seabed corridor (|x| <= 8.5)
        const inCanyon = smoothstep(-6, 12, pz) * (1 - smoothstep(154, 168, pz));
        px = lerp(c.campX * 0.72, c.laneX, inCanyon);
        yaw = localP < 0.98 ? 0 : Math.PI; // face sea once safely on eastern cliff in S7
      }

      const gy = groundY(px, pz);
      const isWalking = caravanMarchProgress > 0.01 && caravanMarchProgress < 0.96;
      const bob = isWalking ? Math.abs(Math.sin(t * 6.5 + c.phase)) * 0.075 : Math.sin(t * 2.2 + c.phase) * 0.015;
      const sway = isWalking ? Math.sin(t * 6.5 + c.phase) * 0.05 : 0;

      dummy.position.set(px, gy + bob, pz);
      dummy.rotation.set(sway * 0.4, yaw, sway);
      dummy.scale.set(1.0, c.scaleY, 1.0);
      dummy.updateMatrix();
      bodyInst.setMatrixAt(i, dummy.matrix);
      headInst.setMatrixAt(i, dummy.matrix);

      if (c.hasLantern) {
        const lx = px + 0.32;
        const lz = pz + 0.22;
        const poleTilt = isWalking ? Math.sin(t * 6.5 + c.phase) * 0.08 : Math.sin(t * 3.1 + c.phase) * 0.06 * (1 + caravanPanic);
        dummy.position.set(lx, gy + bob, lz);
        dummy.rotation.set(poleTilt, 0, poleTilt * 0.6);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poleInst.setMatrixAt(i, dummy.matrix);

        // Flame tip at top of 1.95m pole
        const flicker = 0.85 + 0.25 * Math.sin(t * 14.0 + c.phase * 3.0);
        dummy.position.set(lx + Math.sin(poleTilt) * 0.1, gy + bob + 1.98, lz + Math.sin(poleTilt) * 0.1);
        dummy.rotation.set(0, t * 2.0 + c.phase, 0);
        dummy.scale.setScalar(flicker);
        dummy.updateMatrix();
        flameInst.setMatrixAt(i, dummy.matrix);

        lightSumZ += pz;
        lightSamples++;
      }
    }
    bodyInst.instanceMatrix.needsUpdate = true;
    headInst.instanceMatrix.needsUpdate = true;
    poleInst.instanceMatrix.needsUpdate = true;
    flameInst.instanceMatrix.needsUpdate = true;

    const avgZ = lightSamples > 0 ? lightSumZ / lightSamples : -10;
    caravanLights[0].position.set(-4, groundY(-4, avgZ - 6) + 2.6, avgZ - 6);
    caravanLights[1].position.set(1, groundY(1, avgZ) + 2.8, avgZ);
    caravanLights[2].position.set(4, groundY(4, avgZ + 7) + 2.6, avgZ + 7);

    // --- Update Chariots ---
    // Cumulative travel distance proxy so wheel rotation matches motion cleanly
    const wheelAngle = (chariotFrontZ + 95) / WORLD.chariotWheelRadius;
    const dustFade = clamp(chariotSpeedFactor, 0, 1) * (1 - smoothstep(0.15, 0.7, chariotSubmerged));
    dustMat.opacity = 0.34 * dustFade;

    for (let idx = 0; idx < chariots.length; idx++) {
      const ch = chariots[idx];
      const spec = chariotSpecs[idx];
      // Narrow formation inside seabed corridor so outer chariots stay cleanly clear of water walls!
      const inCorridor = smoothstep(-10, 8, chariotFrontZ);
      const cx = spec.x * lerp(1.0, 0.56, inCorridor);
      const cz = chariotFrontZ + spec.zOff;
      const gy = groundY(cx, cz);

      // Terrain slope pitch so wheels kiss dunes & seabed cleanly
      const gyFront = groundY(cx, cz + 1.4);
      const gyBack = groundY(cx, cz - 1.4);
      const terrainPitch = -Math.atan2(gyFront - gyBack, 2.8);
      const jolt = Math.sin(t * 16.0 + ch.phase) * 0.035 * chariotSpeedFactor;

      // Sink & tumble smoothly when engulfed by collapsing sea walls
      const sinkY = chariotSubmerged * -4.2;
      const tumbleRot = chariotSubmerged * ((idx % 2 === 0 ? 1 : -1) * 0.55);

      ch.unit.position.set(cx, gy + jolt + sinkY, cz);
      ch.unit.rotation.set(terrainPitch + tumbleRot * 0.4, 0, tumbleRot);
      ch.unit.visible = chariotSubmerged < 0.95;

      // Spoked wheel spin locked to distance traveled
      ch.wheelL.rotation.x = wheelAngle;
      ch.wheelR.rotation.x = wheelAngle;

      // Gallop leg animation
      const gallop = t * 11.5 * Math.max(0.25, chariotSpeedFactor) + ch.phase;
      for (const h of ch.horses) {
        h.frontLegs.rotation.x = Math.sin(gallop) * 0.58 * chariotSpeedFactor;
        h.backLegs.rotation.x = Math.sin(gallop + Math.PI * 0.85) * 0.55 * chariotSpeedFactor;
        h.hGrp.position.y = Math.abs(Math.sin(gallop)) * 0.09 * chariotSpeedFactor;
      }

      // Billowing crimson war banner
      const bPos = ch.bannerMesh.geometry.attributes.position;
      const bBase = ch.bannerBase;
      for (let vi = 0; vi < bPos.count; vi++) {
        const bx = bBase[vi * 3];
        const by = bBase[vi * 3 + 1];
        const distOut = clamp(-bx / 0.95, 0, 1);
        const waveZ = Math.sin(t * 9.5 - distOut * 5.0 + ch.phase) * 0.18 * distOut;
        bPos.setXYZ(vi, bx, by, waveZ);
      }
      bPos.needsUpdate = true;
    }

    pursuitLight.position.set(0, groundY(0, chariotFrontZ) + 2.5, chariotFrontZ + 1.5);
    pursuitLight.intensity = 14.0 * (1 - smoothstep(0.1, 0.7, chariotSubmerged));

    // Update trailing dust plumes behind chariots
    for (let i = 0; i < dustCount; i++) {
      const d = dustSeeds[i];
      if (dustFade < 0.02 || wallRise > 0.85) {
        dummy.position.set(0, -50, 0);
        dummy.scale.setScalar(0.001);
      } else {
        const spec = chariotSpecs[d.chariotIdx];
        const inCorridor = smoothstep(-10, 8, chariotFrontZ);
        const cx = spec.x * lerp(1.0, 0.56, inCorridor);
        const cz = chariotFrontZ + spec.zOff;
        const life = (t * d.speed + d.phase) % 1.0;
        const dz = cz - 1.2 - life * 11.5;
        const dx = cx + d.spreadX * (0.4 + life * 1.1);
        const dy = groundY(dx, dz) + 0.35 + life * 3.2;
        const sc = d.scale * (0.5 + life * 1.5) * dustFade;
        dummy.position.set(dx, dy, dz);
        dummy.scale.set(sc, sc * 0.8, 1);
        dummy.quaternion.copy(camera.quaternion);
      }
      dummy.updateMatrix();
      dustInst.setMatrixAt(i, dummy.matrix);
    }
    dustInst.instanceMatrix.needsUpdate = true;
  }

  return { group, updateCrowdAndChariots };
}
