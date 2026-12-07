import * as THREE from "three";
import {
  WORLD,
  clamp,
  easeInOutCubic,
  easeOutCubic,
  groundY,
  lerp,
  remap,
  smoothstep,
  smootherstep,
} from "./constants.js";

export const FILM_DURATION = 86.0;

// Exact physical action & transition timestamps exported to window.EV for audio/mix.py
export const FILM_EVENTS = [
  { t: 0.05, type: "scene_shore_open", v: 0.85, pan: 0.0 },
  { t: 1.40, type: "surf_crash", v: 0.85, pan: -0.25 },
  { t: 7.20, type: "surf_crash", v: 0.80, pan: 0.25 },
  { t: 14.55, type: "chariot_charge", v: 0.95, pan: -0.35 },
  { t: 17.50, type: "chariot_rumble_peak", v: 1.0, pan: 0.1 },
  { t: 21.40, type: "lantern_panic", v: 0.72, pan: 0.15 },
  { t: 28.45, type: "musa_step_forward", v: 0.68, pan: 0.0 },
  { t: 35.30, type: "staff_raise", v: 0.85, pan: 0.0 },
  { t: 38.60, type: "silence_drop", v: 1.0, pan: 0.0 },
  { t: 40.40, type: "staff_strike", v: 1.0, pan: 0.0 },
  { t: 42.45, type: "sea_split_roar", v: 1.0, pan: 0.0 },
  { t: 46.40, type: "walls_rise_peak", v: 1.0, pan: 0.0 },
  { t: 53.60, type: "caravan_march", v: 0.85, pan: 0.0 },
  { t: 57.50, type: "water_wall_drone", v: 0.85, pan: 0.0 },
  { t: 62.20, type: "chariot_seabed_enter", v: 0.95, pan: -0.15 },
  { t: 71.15, type: "staff_close_cue", v: 0.85, pan: 0.0 },
  { t: 73.50, type: "sea_collapse_boom", v: 1.0, pan: 0.0 },
  { t: 77.20, type: "dawn_calm_transition", v: 0.90, pan: 0.0 },
];

const _camPos = new THREE.Vector3();
const _camTarget = new THREE.Vector3();

function safeCamY(x, z, desiredY, minClearance = 1.45) {
  return Math.max(desiredY, groundY(x, z) + minClearance);
}

export function evaluateTimeline(t, camera, isSheet = false) {
  // 1. World & Miracle State Curves
  const dawnMix = smootherstep(74.5, 81.5, t);
  const partBeam =
    smootherstep(42.2, 46.5, t) * (1.0 - smootherstep(73.2, 76.2, t));

  // Distant storm lightning flashes during dark storm acts (S1-S3)
  const bolt1 = Math.exp(-Math.pow((t - 6.3) / 0.25, 2));
  const bolt2 = Math.exp(-Math.pow((t - 23.8) / 0.22, 2));
  const bolt3 = Math.exp(-Math.pow((t - 37.9) / 0.28, 2));
  const lightning = clamp(bolt1 * 0.7 + bolt2 * 0.85 + bolt3 * 0.9, 0, 1);

  // Staff impact shockwave at t = 40.40s
  const dtStrike = Math.max(0, t - 40.40);
  const shockActive = t >= 40.40 && t <= 44.5;
  const shockRadius = shockActive ? dtStrike * 26.0 : 0.0;
  const shockAmp = shockActive ? Math.exp(-dtStrike * 0.85) : 0.0;
  const miraclePulse = Math.exp(-Math.pow((t - 40.42) / 0.48, 2)) + 0.55 * Math.exp(-Math.pow((t - 71.8) / 0.55, 2));
  const miracleFlash = Math.exp(-Math.pow((t - 40.40) / 0.26, 2));

  // Parting sea corridor opening (S4) and closing collapse (S6)
  const splitProgress = smootherstep(42.4, 49.4, t);
  const collapseMix = smootherstep(73.4, 76.6, t);
  const corridorHalfW = WORLD.corridorMaxHalfW * splitProgress;
  const wallRise = splitProgress * (1.0 - smoothstep(0.65, 1.0, collapseMix));
  const partFrontZ = t < 42.4 ? -12.0 : lerp(-4.0, 165.0, easeOutCubic(remap(t, 42.4, 49.0)));
  const waveAmp = lerp(0.88, 0.20, dawnMix) + Math.sin(clamp(collapseMix, 0, 1) * Math.PI) * 0.65;

  // 2. Prophet Musa position & gesture choreography
  let mosesX = 0.0;
  let mosesZ = -3.6;
  let mosesYaw = 0.0; // faces +Z (the sea)
  let walkPhase = 0.0;
  let walkAmp = 0.0;

  if (t >= 28.4 && t < 42.4) {
    // Steps forward to water's edge rock in S3
    const stepP = smootherstep(28.4, 31.4, t);
    mosesZ = lerp(-3.6, -1.2, stepP);
    walkPhase = stepP * Math.PI * 2.2;
    walkAmp = Math.sin(stepP * Math.PI) * 0.9;
  } else if (t >= 42.4 && t < 53.4) {
    // Stands at shoreline edge witnessing sea part, then walks down to follow caravan
    const startCross = smootherstep(49.5, 53.4, t);
    mosesZ = lerp(-1.2, 36.0, startCross);
    mosesX = lerp(0.0, 1.8, startCross);
    walkPhase = startCross * 24.0;
    walkAmp = startCross > 0.01 ? 0.85 : 0.0;
  } else if (t >= 53.4 && t < 68.2) {
    // Walks steadily along seabed corridor ahead/beside caravan onto eastern cliff
    const crossP = remap(t, 53.4, 68.2);
    mosesZ = lerp(36.0, 164.0, easeInOutCubic(crossP));
    mosesX = lerp(1.8, -1.6, smoothstep(0.5, 1.0, crossP));
    walkPhase = (t - 53.4) * 5.2;
    walkAmp = 0.95 * (1.0 - smoothstep(0.92, 1.0, crossP));
  } else if (t >= 68.2) {
    // Stands firmly on eastern shore cliff, turns back toward sea (-Z) to close the waters
    mosesX = -1.6;
    mosesZ = 164.0;
    const turnBack = smootherstep(68.2, 70.4, t);
    mosesYaw = lerp(0.0, Math.PI, turnBack);
  }

  // Staff raise & strike curve (S3 & S6)
  const raise1 = smootherstep(35.1, 38.2, t) * (1.0 - smootherstep(40.5, 42.2, t));
  const strike1 = smootherstep(39.7, 40.40, t) * (1.0 - smootherstep(41.2, 42.3, t));
  const raise2 = smootherstep(70.9, 72.8, t) * (1.0 - smootherstep(74.8, 76.8, t));
  const staffRaise = clamp(raise1 + raise2, 0, 1);
  const staffGlow = clamp(
    smootherstep(36.5, 40.4, t) * (1.0 - smootherstep(41.5, 44.0, t)) +
      smootherstep(71.0, 73.2, t) * (1.0 - smootherstep(74.5, 76.5, t)),
    0,
    1
  );

  const windStrength = lerp(1.15, 0.25, dawnMix) * (1.0 - 0.65 * Math.exp(-Math.pow((t - 39.0) / 0.55, 2)));

  // 3. Caravan & Chariots progress
  const caravanPanic = smoothstep(19.5, 23.0, t) * (1.0 - smoothstep(42.0, 46.0, t));
  const caravanMarchProgress = smootherstep(48.0, 69.5, t);

  // Chariot pursuit curve: ridge charge (S2), brief halt in awe (S3-S4), reckless corridor chase (S5-S6)
  let chariotFrontZ = -88.0;
  let chariotSpeedFactor = 0.0;
  if (t < 14.5) {
    chariotFrontZ = lerp(-96, -80, t / 14.5);
    chariotSpeedFactor = 0.65;
  } else if (t < 28.0) {
    chariotFrontZ = lerp(-80, -44, easeInOutCubic((t - 14.5) / 13.5));
    chariotSpeedFactor = 1.0;
  } else if (t < 54.0) {
    // Pause at cliff edge witnessing the sea wall miracle before spurring on
    chariotFrontZ = lerp(-44, -26, smoothstep(28.0, 42.0, t));
    chariotSpeedFactor = 0.22 * (1 - smoothstep(38, 44, t));
  } else if (t < 74.8) {
    chariotFrontZ = lerp(-26, 76, easeInOutCubic((t - 54.0) / 20.8));
    chariotSpeedFactor = 1.15;
  } else {
    chariotFrontZ = 76 + (t - 74.8) * 1.5;
    chariotSpeedFactor = 0.15;
  }
  const chariotSubmerged = smootherstep(74.2, 76.6, t);

  // 4. Camera Choreography (All 7 Shots + Model Sheet Diagnostic Override)
  let fov = 38;
  let focusZ = 0;

  if (isSheet) {
    // Model-sheet diagnostic framing when ?sheet=1
    if (t < 20) {
      // Tile 1: Close inspection on Prophet Musa & Wooden Staff (full figure framed!)
      fov = 36;
      _camPos.set(2.2, groundY(2.2, mosesZ - 3.3) + 1.35, mosesZ - 3.3);
      _camTarget.set(mosesX, groundY(mosesX, mosesZ) + 1.05, mosesZ);
    } else if (t < 42) {
      // Tile 2: Close inspection on Pharaoh's Bronze Chariot & Articulated Steeds
      fov = 34;
      _camPos.set(5.2, groundY(5.2, chariotFrontZ + 4.8) + 2.0, chariotFrontZ + 4.8);
      _camTarget.set(0.0, groundY(0, chariotFrontZ) + 1.05, chariotFrontZ + 0.8);
    } else if (t < 53) {
      // Tile 3: Monumental 44m Parted Sea Walls & Seabed Corridor
      fov = 46;
      _camPos.set(0.0, groundY(0, 22) + 4.8, 22);
      _camTarget.set(0, 14.0, 96);
    } else {
      // Tile 4: Lantern-bearing Caravan walking inside the Canyon (at t=57.5s, crowd spans z=32..82)
      fov = 36;
      _camPos.set(-3.8, groundY(-3.8, 86) + 2.1, 86);
      _camTarget.set(0.5, groundY(0.5, 58) + 1.4, 58);
    }
    focusZ = _camTarget.z;
  } else if (t < 14.5) {
    // S1: Low-angle Western Shore Trap -> rises past Musa silhouette toward storm sea & lanterns
    const u = easeInOutCubic(t / 14.5);
    fov = lerp(36, 39, u);
    const cx = lerp(-3.6, -2.5, u);
    const cz = lerp(-5.8, -6.5, u);
    const cy = safeCamY(cx, cz, lerp(0.85, 2.25, u), 0.75);
    _camPos.set(cx, cy, cz);
    _camTarget.set(lerp(-1.5, 0.2, u), lerp(0.55, 1.55, u), lerp(6.0, 12.0, u));
    focusZ = 4.0;
  } else if (t < 21.0) {
    // S2a: Dynamic lateral tracking alongside Pharaoh's Chariots charging down desert ridge
    const u = (t - 14.5) / 6.5;
    fov = 42;
    const cx = lerp(10.5, 7.6, u);
    const cz = chariotFrontZ + lerp(11.5, 8.8, u);
    const cy = safeCamY(cx, cz, groundY(cx, cz) + lerp(2.2, 3.1, u), 1.6);
    _camPos.set(cx, cy, cz);
    _camTarget.set(-0.5, groundY(0, chariotFrontZ) + 1.4, chariotFrontZ - 3.5);
    focusZ = chariotFrontZ;
  } else if (t < 28.0) {
    // S2b: Medium-tele on terrified lantern-lit Israelite camp looking back toward pursuit ridge
    const u = easeInOutCubic((t - 21.0) / 7.0);
    fov = 29;
    const cx = lerp(6.4, 4.2, u);
    const cz = lerp(-5.0, -5.8, u);
    _camPos.set(cx, safeCamY(cx, cz, groundY(cx, cz) + 2.0, 1.5), cz);
    _camTarget.set(-3.5, groundY(-3.5, -15) + 1.45, -15.0);
    focusZ = -14.0;
  } else if (t < 42.4) {
    // S3: Heroic low-angle 3/4 behind Musa -> pushes in closer as staff lifts -> micro-shake at 40.4s strike
    const u = smootherstep(28.0, 40.4, t);
    fov = lerp(33, 29, u);
    const strikeShake =
      t >= 40.4 && t < 41.3
        ? Math.sin((t - 40.4) * 58.0) * 0.045 * Math.exp(-(t - 40.4) * 4.5)
        : 0.0;
    const cx = lerp(1.65, 1.25, u) + strikeShake;
    const cz = lerp(-4.5, mosesZ - 2.35, u);
    const cy = safeCamY(cx, cz, groundY(cx, cz) + lerp(1.35, 1.05, u), 0.95) + strikeShake * 0.6;
    _camPos.set(cx, cy, cz);
    _camTarget.set(0.05, groundY(0, mosesZ) + lerp(1.35, 1.55, raise1), mosesZ + 2.5);
    focusZ = mosesZ;
  } else if (t < 53.4) {
    // S4: SIGNATURE SHOT — Continuous crane-dolly soaring from shoreline up over parting sea & diving into canyon
    const u = easeInOutCubic((t - 42.4) / 11.0);
    fov = lerp(46, 38, u);
    // Smooth quadratic arc in Y & Z
    const cx = lerp(2.0, 0.0, smoothstep(0.0, 0.45, u));
    const cz = lerp(-3.8, 42.0, u);
    const arcY = Math.sin(u * Math.PI) * 14.5;
    const cy = safeCamY(cx, cz, lerp(2.8, 3.4, u) + arcY, 1.8);
    _camPos.set(cx, cy, cz);
    _camTarget.set(0.0, lerp(1.8, 7.5, Math.sin(u * Math.PI * 0.75)), cz + lerp(28.0, 56.0, u));
    focusZ = cz + 25.0;
  } else if (t < 61.8) {
    // S5: Low lateral dolly inside the wet seabed canyon alongside lantern caravan & towering water walls
    const u = (t - 53.4) / 8.4;
    fov = 36;
    const leadZ = lerp(44.0, 102.0, u);
    const cx = clamp(lerp(-4.2, -3.4, u), -CORRIDOR_SAFE_X, CORRIDOR_SAFE_X);
    const cz = leadZ + 11.5;
    _camPos.set(cx, safeCamY(cx, cz, groundY(cx, cz) + 2.0, 1.5), cz);
    _camTarget.set(0.8, groundY(0.8, leadZ) + 1.55, leadZ - 5.0);
    focusZ = leadZ;
  } else if (t < 67.8) {
    // S6a: Reverse angle inside seabed canyon as Pharaoh's chariots charge recklessly into the sea gap
    const u = (t - 61.8) / 6.0;
    fov = 38;
    const cx = lerp(-2.8, -1.8, u);
    const cz = lerp(88.0, 96.0, u);
    _camPos.set(cx, safeCamY(cx, cz, groundY(cx, cz) + 2.2, 1.5), cz);
    _camTarget.set(0.0, groundY(0, chariotFrontZ) + 1.5, chariotFrontZ + 2.0);
    focusZ = chariotFrontZ + 12.0;
  } else if (t < 73.0) {
    // S6b: Eastern shore cliff — last lanterns safe, Musa turns back and raises staff to close the waters
    const u = easeInOutCubic((t - 67.8) / 5.2);
    fov = 34;
    const cx = lerp(3.4, 2.2, u);
    const cz = lerp(171.5, 169.8, u);
    _camPos.set(cx, safeCamY(cx, cz, groundY(cx, cz) + 1.9, 1.4), cz);
    _camTarget.set(-1.4, groundY(-1.4, 164) + 1.55, 158.0);
    focusZ = 160.0;
  } else if (t < 76.8) {
    // S6c: Monumental wide view of the twin 44m water walls crashing together over the pursuing chariots
    const u = (t - 73.0) / 3.8;
    fov = 44;
    const crashShake =
      t >= 74.0 && t < 76.2
        ? Math.sin((t - 74.0) * 44.0) * 0.09 * Math.exp(-(t - 74.0) * 1.4)
        : 0.0;
    const cx = lerp(14.5, 11.5, u) + crashShake;
    const cz = lerp(146.0, 154.0, u);
    const cy = safeCamY(cx, cz, lerp(21.0, 18.0, u), 2.5) + crashShake * 0.6;
    _camPos.set(cx, cy, cz);
    _camTarget.set(0.0, lerp(11.0, 4.5, u), 66.0);
    focusZ = 66.0;
  } else {
    // S7: Serene eastern cliff dawn pull-back over calm shimmering Red Sea
    const u = easeInOutCubic((t - 76.8) / (FILM_DURATION - 76.8));
    fov = lerp(36, 40, u);
    const cx = lerp(-5.5, -10.5, u);
    const cz = lerp(176.0, 192.0, u);
    const cy = safeCamY(cx, cz, groundY(cx, cz) + lerp(2.2, 5.2, u), 1.6);
    _camPos.set(cx, cy, cz);
    _camTarget.set(lerp(-1.2, 0.0, u), lerp(1.5, 2.2, u), lerp(145.0, 95.0, u));
    focusZ = 148.0;
  }

  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.position.copy(_camPos);
  camera.lookAt(_camTarget);

  return {
    dawnMix,
    partBeam,
    lightning,
    miraclePulse,
    miracleFlash,
    shockRadius,
    shockAmp,
    waveAmp,
    corridorHalfW,
    wallRise,
    partFrontZ,
    collapseMix,
    mosesState: {
      x: mosesX,
      z: mosesZ,
      yaw: mosesYaw,
      walkPhase,
      walkAmp,
      staffRaise,
      strikeSnap: strike1,
      windStrength,
      glowAmount: staffGlow,
    },
    crowdState: {
      caravanMarchProgress,
      caravanPanic,
      chariotFrontZ,
      chariotSpeedFactor,
      chariotSubmerged,
      wallRise,
    },
    focusZ,
  };
}

const CORRIDOR_SAFE_X = WORLD.corridorMaxHalfW - 3.0;
